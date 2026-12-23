package nl.brandwijk.gezinsplanner

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import com.google.firebase.messaging.FirebaseMessaging
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import kotlinx.coroutines.tasks.await

/** Bericht van de server na elke wijziging: widget verversen, en een melding als de ander iets veranderde. */
class PushService : FirebaseMessagingService() {
    override fun onNewToken(token: String) {
        Api.start(this)
        if (Api.ingelogd) runCatching { Api.meldTelefoonAan(token) }
    }

    override fun onMessageReceived(bericht: RemoteMessage) {
        Api.start(this)
        if (!Api.ingelogd) return
        Werk.nu(this)
        val d = bericht.data
        if (d["soort"] == "week") {
            if (Api.weekmelding) Push.toon(this, 7701, d["naam"].orEmpty(), d["tekst"].orEmpty(), d["datum"], "#/week/")
            return
        }
        if (d["soort"] == "avond") {
            if (Api.avondmelding) Push.toon(this, 7700, d["naam"].orEmpty(), d["tekst"].orEmpty(), d["datum"])
            return
        }
        if (d["soort"] != "nieuws" || d["door"] == Api.mijnId || !Api.meldingen) return
        Push.toon(this, d["id"]?.toIntOrNull() ?: 0, d["naam"].orEmpty(), d["tekst"].orEmpty(), d["datum"])
    }
}

object Push {
    private const val KANAAL = "nieuws"

    fun kanaal(context: Context) {
        context.getSystemService(NotificationManager::class.java).createNotificationChannel(
            NotificationChannel(KANAAL, "Wijzigingen in de planner", NotificationManager.IMPORTANCE_DEFAULT).apply {
                description = "Als de ander iets toevoegt of verandert"
            })
    }

    fun toon(context: Context, id: Int, naam: String, tekst: String, datum: String?, pad: String = "#/dag/") {
        kanaal(context)
        val open = PendingIntent.getActivity(context, id,
            Intent(Intent.ACTION_VIEW, Uri.parse(PLANNER + if (datum.isNullOrBlank()) "" else "$pad$datum")),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        val n = android.app.Notification.Builder(context, KANAAL)
            .setSmallIcon(R.drawable.ic_melding)
            .setContentTitle(if (naam.isBlank()) "Gezinsplanner" else naam)
            .setContentText(tekst)
            .setStyle(android.app.Notification.BigTextStyle().bigText(tekst))
            .setContentIntent(open)
            .setAutoCancel(true)
            .setGroup("planner")
            .build()
        runCatching { context.getSystemService(NotificationManager::class.java).notify(id, n) }
    }

    /** Haalt het token van deze telefoon op en meldt het aan. Blokkeert niet de hoofdthread als je hem in een coroutine aanroept. */
    suspend fun aanmelden() {
        try {
            val token = kotlinx.coroutines.withTimeoutOrNull(45_000) { FirebaseMessaging.getInstance().token.await() }
                ?: throw IllegalStateException("Google gaf na 45 seconden geen pushcode")
            kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) { Api.meldTelefoonAan(token) }
            Api.pushStatus = "Aangemeld om " + java.time.LocalTime.now().format(java.time.format.DateTimeFormatter.ofPattern("HH:mm"))
        } catch (e: Exception) {
            Api.pushStatus = "Aanmelden mislukt: " + (e.message ?: e.javaClass.simpleName).take(160)
            val oorzaak = generateSequence(e as Throwable) { it.cause }.take(4).joinToString(" <- ") { "${it.javaClass.simpleName}: ${it.message}" }
            kotlinx.coroutines.withContext(kotlinx.coroutines.NonCancellable + kotlinx.coroutines.Dispatchers.IO) { Api.meldPushFout(oorzaak) }
            throw e
        }
    }

    /** Opnieuw aanmelden als dat meer dan een dag geleden is (of mislukte). */
    suspend fun zoNodig() {
        if (System.currentTimeMillis() - Api.pushOp > 24 * 3600_000L) runCatching { aanmelden() }
    }

    suspend fun afmelden() {
        runCatching {
            val token = FirebaseMessaging.getInstance().token.await()
            kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) { Api.meldTelefoonAf(token) }
        }
    }
}

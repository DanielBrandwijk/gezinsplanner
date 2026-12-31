package nl.brandwijk.gezinsplanner

import android.content.Context
import android.content.SharedPreferences
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

/** Inloggen en gegevens ophalen. Alle functies blokkeren: aanroepen buiten de hoofdthread. */
object Api {
    private const val BASIS = "https://ijjfyxqhvdodpxhrvntm.supabase.co"
    // Openbare sleutel; de beveiliging zit in de database.
    private const val SLEUTEL = "sb_publishable_MA9LoY4p1CAiubU6paW1QA_d4SZmEp_"

    class Fout(bericht: String, val status: Int = 0) : Exception(bericht)

    private lateinit var opslag: SharedPreferences

    fun start(context: Context) {
        versie = runCatching { context.packageManager.getPackageInfo(context.packageName, 0).versionName }.getOrNull() ?: "?"
        if (!::opslag.isInitialized) opslag = context.getSharedPreferences("sessie", Context.MODE_PRIVATE)
    }

    val ingelogd get() = opslag.contains("refresh")
    val mail get() = opslag.getString("mail", "")!!
    val mijnId get() = opslag.getString("id", "")!!
    var thema: String
        get() = opslag.getString("thema", "auto")!!
        set(v) { opslag.edit().putString("thema", v).apply() }
    var weekmelding: Boolean
        get() = opslag.getBoolean("weekmelding", true)
        set(v) { opslag.edit().putBoolean("weekmelding", v).apply() }
    var avondmelding: Boolean
        get() = opslag.getBoolean("avondmelding", true)
        set(v) { opslag.edit().putBoolean("avondmelding", v).apply() }
    /** Uitkomst van het aanmelden voor pushberichten, om te tonen in de app. */
    var pushStatus: String
        get() = opslag.getString("push_status", "Nog niet aangemeld")!!
        set(v) { opslag.edit().putString("push_status", v).putLong("push_op", if (v.startsWith("Aangemeld")) System.currentTimeMillis() else 0).apply() }
    val pushOp get() = opslag.getLong("push_op", 0)
    var meldingen: Boolean
        get() = opslag.getBoolean("meldingen", true)
        set(v) { opslag.edit().putBoolean("meldingen", v).apply() }

    private fun vraag(pad: String, body: Any? = null, token: String? = null, methode: String? = null, extra: Map<String, String> = emptyMap()): String {
        try {
            val c = URL(BASIS + pad).openConnection() as HttpURLConnection
            try {
                c.connectTimeout = 15000
                c.readTimeout = 25000
                c.setRequestProperty("apikey", SLEUTEL)
                if (token != null) c.setRequestProperty("Authorization", "Bearer $token")
                extra.forEach { (n, w) -> c.setRequestProperty(n, w) }
                if (body != null) {
                    c.requestMethod = "POST"
                    c.doOutput = true
                    c.setRequestProperty("Content-Type", "application/json")
                    c.outputStream.use { it.write(body.toString().toByteArray()) }
                }
                if (methode != null) c.requestMethod = methode
                val status = c.responseCode
                val stroom = if (status < 400) c.inputStream else c.errorStream
                val tekst = stroom?.bufferedReader()?.use { it.readText() }.orEmpty()
                if (status >= 400) {
                    val j = runCatching { JSONObject(tekst) }.getOrNull()
                    val uitleg = listOf("msg", "message", "error_description")
                        .firstNotNullOfOrNull { j?.optString(it)?.takeIf(String::isNotBlank) }
                    throw Fout(uitleg ?: "Er ging iets mis ($status).", status)
                }
                return tekst
            } finally { c.disconnect() }
        } catch (e: IOException) {
            throw Fout("Geen internetverbinding.")
        }
    }

    private fun bewaar(tekst: String, mail: String? = null) {
        val j = JSONObject(tekst)
        val e = opslag.edit()
            .putString("token", j.getString("access_token"))
            .putString("refresh", j.getString("refresh_token"))
            .putLong("tot", System.currentTimeMillis() + j.optLong("expires_in", 3600) * 1000)
        j.optJSONObject("user")?.optString("id")?.takeIf { it.isNotBlank() }?.let { e.putString("id", it) }
        if (mail != null) e.putString("mail", mail)
        e.commit()
    }

    fun inloggen(mail: String, wachtwoord: String) {
        try {
            bewaar(vraag("/auth/v1/token?grant_type=password", JSONObject().put("email", mail).put("password", wachtwoord)), mail)
        } catch (e: Fout) {
            throw if (e.status == 400) Fout("E-mailadres of wachtwoord klopt niet.", 400) else e
        }
    }

    /** Leessleutel van de widget: ziet alleen vandaag en morgen. "ingetrokken" = losgekoppeld, dan niet vanzelf een nieuwe maken. */
    private var leessleutel: String?
        get() = opslag.getString("leessleutel", null)
        set(v) { opslag.edit().putString("leessleutel", v).commit() }
    val losgekoppeld get() = leessleutel == INGETROKKEN
    private const val INGETROKKEN = "ingetrokken"

    /** Maakt deze telefoon (opnieuw) bekend als widget. */
    fun koppel() {
        val s = vraag("/rest/v1/rpc/gp_widget_sleutel_maak", JSONObject().put("p_naam", android.os.Build.MODEL ?: "Telefoon"), token()).trim().trim('"')
        if (s.length != 48) throw Fout("Koppelen lukte niet.")
        leessleutel = s
    }

    /** Vandaag en morgen, opgehaald met de leessleutel en niet met je inlog. */
    @Synchronized
    fun widget(): JSONObject {
        if (losgekoppeld) throw Fout(LOS, 401)
        if (leessleutel == null) koppel()
        val j = JSONObject(vraag("/rest/v1/rpc/gp_widget", JSONObject().put("p_sleutel", leessleutel)))
        if (!j.optBoolean("toegang")) { leessleutel = INGETROKKEN; throw Fout(LOS, 401) }
        return j
    }
    const val LOS = "Losgekoppeld. Koppel opnieuw in de app."

    fun sleutels() = rpc("gp_widget_sleutels", JSONObject())
    fun trekIn(id: Long) { vraag("/rest/v1/rpc/gp_widget_sleutel_weg", JSONObject().put("p_id", id), token()) }
    /** Gooit de eigen sleutel weg op de server; bij geen internet blijft hij staan en kun je hem elders intrekken. */
    fun ontkoppel() { leessleutel?.takeIf { it != INGETROKKEN }?.let { s -> runCatching { vraag("/rest/v1/rpc/gp_widget_los", JSONObject().put("p_sleutel", s)) } } }

    fun uitloggen() {
        val melding = opslag.getBoolean("meldingen", true)
        val th = thema
        opslag.edit().clear().putBoolean("meldingen", melding).putString("thema", th).commit()
    }

    /** Waarom aanmelden voor pushberichten mislukte, zodat het te zien is zonder de telefoon. */
    fun meldPushFout(tekst: String) {
        runCatching { vraag("/rest/v1/gp_pushfouten", JSONObject().put("tekst", tekst.take(500)).put("versie", versie), token(), extra = mapOf("Prefer" to "return=minimal")) }
    }
    var versie = "?"
        private set

    /** Deze telefoon aanmelden voor berichten na een wijziging. */
    fun meldTelefoonAan(pushToken: String) {
        vraag("/rest/v1/gp_apparaten?on_conflict=push_token",
            JSONObject().put("push_token", pushToken).put("laatst_gezien", java.time.Instant.now().toString()), token(),
            extra = mapOf("Prefer" to "resolution=merge-duplicates,return=minimal"))
    }

    fun meldTelefoonAf(pushToken: String) {
        vraag("/rest/v1/gp_apparaten?push_token=eq.$pushToken", token = token(), methode = "DELETE")
    }

    @Synchronized
    private fun token(): String {
        val refresh = opslag.getString("refresh", null) ?: throw Fout("Log in in de app.", 401)
        if (opslag.getLong("tot", 0) - System.currentTimeMillis() > 60_000) return opslag.getString("token", "")!!
        try {
            bewaar(vraag("/auth/v1/token?grant_type=refresh_token", JSONObject().put("refresh_token", refresh)))
        } catch (e: Fout) {
            if (e.status == 400 || e.status == 401 || e.status == 403) {
                uitloggen()
                throw Fout("Log opnieuw in in de app.", 401)
            }
            throw e
        }
        return opslag.getString("token", "")!!
    }

    fun rijen(pad: String) = JSONArray(vraag("/rest/v1/$pad", token = token()))

    fun rpc(naam: String, args: JSONObject) = JSONArray(vraag("/rest/v1/rpc/$naam", args, token()))
}

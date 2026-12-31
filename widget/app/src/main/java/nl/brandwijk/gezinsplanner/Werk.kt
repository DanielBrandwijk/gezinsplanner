package nl.brandwijk.gezinsplanner

import android.content.Context
import androidx.glance.appwidget.updateAll
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.OutOfQuotaPolicy
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.time.Duration
import java.time.LocalDate
import java.time.LocalDateTime
import java.util.concurrent.TimeUnit

/** Haalt de gegevens op en tekent de widget opnieuw, ook als ophalen mislukt (na middernacht schuift de dag door). */
class BijwerkWerk(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result {
        val ctx = applicationContext
        Api.start(ctx)
        val uitkomst = if (!Api.ingelogd) Result.success() else try {
            withContext(Dispatchers.IO) { Gegevens.haal(ctx) }
            Push.zoNodig()
            ctx.getSharedPreferences("gegevens", Context.MODE_PRIVATE).edit().remove("fout").apply()
            Result.success()
        } catch (e: Api.Fout) {
            if (Api.losgekoppeld) Gegevens.wis(ctx) // ingetrokken: ook de bewaarde dagen weg
            ctx.getSharedPreferences("gegevens", Context.MODE_PRIVATE).edit().putString("fout", e.message).apply()
            if (e.status == 401 || runAttemptCount >= 3) Result.success() else Result.retry()
        } catch (e: Exception) {
            ctx.getSharedPreferences("gegevens", Context.MODE_PRIVATE).edit().putString("fout", "Bijwerken lukte niet.").apply()
            Result.success()
        }
        PlannerWidget().updateAll(ctx)
        Werk.wissel(ctx)
        return uitkomst
    }
}

object Werk {
    const val AVOND = 18
    private val net = Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()

    /** Elk kwartier bijwerken, vaker staat Android niet toe. Blijft bestaan na herstarten van de telefoon. */
    fun plan(context: Context) {
        WorkManager.getInstance(context).cancelUniqueWork("elk-uur") // van oudere versies
        WorkManager.getInstance(context).enqueueUniquePeriodicWork("elk-kwartier", ExistingPeriodicWorkPolicy.KEEP,
            PeriodicWorkRequestBuilder<BijwerkWerk>(15, TimeUnit.MINUTES).setConstraints(net).build())
        wissel(context)
    }

    fun nu(context: Context) {
        WorkManager.getInstance(context).enqueueUniqueWork("nu", ExistingWorkPolicy.REPLACE,
            OneTimeWorkRequestBuilder<BijwerkWerk>().setConstraints(net)
                .setExpedited(OutOfQuotaPolicy.RUN_AS_NON_EXPEDITED_WORK_REQUEST).build())
    }

    /** Om 18.00 uur komt morgen bovenaan en net na middernacht schuift de dag door, ook zonder internet. */
    fun wissel(context: Context) {
        val nu = LocalDateTime.now()
        val avond = nu.toLocalDate().atTime(AVOND, 0)
        val doel = if (nu < avond) avond else nu.toLocalDate().plusDays(1).atTime(0, 2)
        val wacht = Duration.between(nu, doel).toMillis().coerceAtLeast(0) + 1000
        WorkManager.getInstance(context).enqueueUniqueWork("wissel-$doel", ExistingWorkPolicy.KEEP,
            OneTimeWorkRequestBuilder<BijwerkWerk>().setInitialDelay(wacht, TimeUnit.MILLISECONDS).build())
    }

    fun stop(context: Context) { WorkManager.getInstance(context).cancelAllWork() }
}

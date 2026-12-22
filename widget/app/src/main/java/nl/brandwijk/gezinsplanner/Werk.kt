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
            ctx.getSharedPreferences("gegevens", Context.MODE_PRIVATE).edit().putString("fout", e.message).apply()
            if (e.status == 401 || runAttemptCount >= 3) Result.success() else Result.retry()
        } catch (e: Exception) {
            ctx.getSharedPreferences("gegevens", Context.MODE_PRIVATE).edit().putString("fout", "Bijwerken lukte niet.").apply()
            Result.success()
        }
        PlannerWidget().updateAll(ctx)
        Werk.middernacht(ctx)
        return uitkomst
    }
}

object Werk {
    private val net = Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()

    /** Elk uur bijwerken; blijft bestaan na herstarten van de telefoon. */
    fun plan(context: Context) {
        WorkManager.getInstance(context).enqueueUniquePeriodicWork("elk-uur", ExistingPeriodicWorkPolicy.KEEP,
            PeriodicWorkRequestBuilder<BijwerkWerk>(1, TimeUnit.HOURS).setConstraints(net).build())
        middernacht(context)
    }

    fun nu(context: Context) {
        WorkManager.getInstance(context).enqueueUniqueWork("nu", ExistingWorkPolicy.REPLACE,
            OneTimeWorkRequestBuilder<BijwerkWerk>().setConstraints(net)
                .setExpedited(OutOfQuotaPolicy.RUN_AS_NON_EXPEDITED_WORK_REQUEST).build())
    }

    /** Net na middernacht: vandaag wordt morgen. Eén taak per nacht. */
    fun middernacht(context: Context) {
        val morgen = LocalDate.now().plusDays(1)
        val wacht = Duration.between(LocalDateTime.now(), morgen.atTime(0, 2)).toMillis().coerceAtLeast(0)
        WorkManager.getInstance(context).enqueueUniqueWork("nacht-$morgen", ExistingWorkPolicy.KEEP,
            OneTimeWorkRequestBuilder<BijwerkWerk>().setInitialDelay(wacht, TimeUnit.MILLISECONDS).build())
    }

    fun stop(context: Context) { WorkManager.getInstance(context).cancelAllWork() }
}

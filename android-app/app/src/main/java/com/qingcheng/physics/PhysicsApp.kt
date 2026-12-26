package com.qingcheng.physics

import android.app.Application
import android.content.Context
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import com.google.android.play.core.splitcompat.SplitCompat
import com.qingcheng.physics.core.audio.SpeechAndAudioManager
import com.qingcheng.physics.core.diagnostics.CrashReporter
import com.qingcheng.physics.data.backup.BackupManager
import com.qingcheng.physics.data.local.AppDatabase
import com.qingcheng.physics.data.local.AssetRepository
import com.qingcheng.physics.data.local.UserPreferencesRepository
import com.qingcheng.physics.data.network.OkHttpAiClient
import com.qingcheng.physics.data.repository.PhysicsRepository
import com.qingcheng.physics.domain.hardware.AcousticFftEngine
import com.qingcheng.physics.domain.hardware.SensorLabEngine
import com.qingcheng.physics.domain.vision.VisionPluginManager
import com.qingcheng.physics.system.ReminderReceiver
import com.qingcheng.physics.ui.components.FormulaWebViewPool
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import java.util.concurrent.TimeUnit

class AppContainer(context: Context) {
    val appContext: Context = context.applicationContext

    val database: AppDatabase by lazy { AppDatabase.getInstance(appContext) }
    val preferences: UserPreferencesRepository by lazy { UserPreferencesRepository(appContext) }
    val assets: AssetRepository by lazy { AssetRepository(appContext, database, preferences) }
    val repository: PhysicsRepository by lazy { PhysicsRepository(appContext, database, preferences, assets) }
    val backup: BackupManager by lazy { BackupManager(appContext, database, preferences) }
    val aiClient: OkHttpAiClient by lazy { OkHttpAiClient() }
    val speech: SpeechAndAudioManager by lazy { SpeechAndAudioManager(appContext) }
    val sensors: SensorLabEngine by lazy { SensorLabEngine(appContext) }
    val acoustic: AcousticFftEngine by lazy { AcousticFftEngine(appContext) }
    val formulaPool: FormulaWebViewPool by lazy { FormulaWebViewPool(appContext) }
    val visionManager: VisionPluginManager by lazy { VisionPluginManager(appContext) }
}

class AutoBackupWorker(
    appContext: Context,
    params: WorkerParameters
) : CoroutineWorker(appContext, params) {
    override suspend fun doWork(): Result {
        val app = applicationContext as? PhysicsApp ?: return Result.success()
        app.container.assets.ensureSeeded()
        return app.container.backup.writeAtomicAutoBackup().fold(
            onSuccess = { Result.success() },
            onFailure = { Result.retry() }
        )
    }
}

class PhysicsApp : Application() {
    lateinit var container: AppContainer
        private set

    private val appScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    override fun attachBaseContext(base: Context) {
        super.attachBaseContext(base)
        SplitCompat.install(this)
    }

    override fun onCreate() {
        super.onCreate()
        CrashReporter.install(this)
        container = AppContainer(this)
        ReminderReceiver.ensureChannel(this)
        container.formulaPool.scheduleIdlePrewarm(4)

        appScope.launch {
            container.repository.initializeCatalog()
        }

        val workRequest = PeriodicWorkRequestBuilder<AutoBackupWorker>(24, TimeUnit.HOURS)
            .build()
        WorkManager.getInstance(this).enqueueUniquePeriodicWork(
            "phys_daily_auto_backup",
            ExistingPeriodicWorkPolicy.KEEP,
            workRequest
        )
    }

    override fun onTerminate() {
        container.sensors.stop()
        container.acoustic.stop()
        container.speech.shutdown()
        super.onTerminate()
    }
}

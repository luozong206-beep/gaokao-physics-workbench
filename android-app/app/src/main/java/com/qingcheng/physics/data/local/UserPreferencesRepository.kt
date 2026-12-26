package com.qingcheng.physics.data.local

import android.content.Context
import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.floatPreferencesKey
import androidx.datastore.preferences.core.intPreferencesKey
import androidx.datastore.preferences.core.longPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.core.stringSetPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import com.qingcheng.physics.core.security.KeystoreCrypto
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map

private val Context.dataStore: DataStore<Preferences> by preferencesDataStore(name = "phys_workbench_prefs")

data class UserSettings(
    val themeMode: String = "auto", // "auto" | "light" | "dark"
    val highContrast: Boolean = false,
    val fontScale: Float = 1.0f,
    val eqMask: Boolean = true,
    val dailyGoal: Int = 20,
    val aiUrl: String = "https://api.deepseek.com/chat/completions",
    val aiModel: String = "deepseek-chat",
    val visionModel: String = "deepseek-flash",
    val aiKeyEncrypted: String = "",
    val reminderOn: Boolean = false,
    val reminderHour: Int = 20,
    val reminderMinute: Int = 0,
    val lastBackupAt: Long = 0L,
    val autoBackupAt: Long = 0L,
    val onboardingDone: Boolean = false,
    val stageId: String = "",
    val hideCountdown: Boolean = false,
    val focusBookIds: Set<String> = emptySet(),
    val unfinishedSessionJson: String = "",
    val queuedPhotoMistakeIds: Set<String> = emptySet(),
    val photoReviewStateJson: String = "",
    val dueQuestionJson: String = "",
    val quickAnswersJson: String = "[]"
) {
    fun plainAiKey(): String = KeystoreCrypto.decrypt(aiKeyEncrypted)
    fun hasAiKey(): Boolean = aiKeyEncrypted.isNotBlank()
}

class UserPreferencesRepository(private val context: Context) {
    private object Keys {
        val THEME = stringPreferencesKey("theme")
        val HIGH_CONTRAST = booleanPreferencesKey("high_contrast")
        val FONT_SCALE = floatPreferencesKey("font_scale")
        val EQ_MASK = booleanPreferencesKey("eq_mask")
        val DAILY_GOAL = intPreferencesKey("daily_goal")
        val AI_URL = stringPreferencesKey("ai_url")
        val AI_MODEL = stringPreferencesKey("ai_model")
        val VISION_MODEL = stringPreferencesKey("vision_model")
        val AI_KEY_ENC = stringPreferencesKey("ai_key_enc")
        val REMINDER_ON = booleanPreferencesKey("reminder_on")
        val REMINDER_HOUR = intPreferencesKey("reminder_hour")
        val REMINDER_MIN = intPreferencesKey("reminder_min")
        val LAST_BACKUP = longPreferencesKey("last_backup_at")
        val AUTO_BACKUP = longPreferencesKey("auto_backup_at")
        val ONBOARDING_DONE = booleanPreferencesKey("onboarding_done")
        val STAGE_ID = stringPreferencesKey("stage_id")
        val HIDE_COUNTDOWN = booleanPreferencesKey("hide_countdown")
        val FOCUS_BOOKS = stringSetPreferencesKey("focus_books")
        val UNFINISHED_SESSION = stringPreferencesKey("unfinished_session_json")
        val QUEUED_PHOTOS = stringSetPreferencesKey("queued_photo_mistake_ids")
        val PHOTO_REVIEW_STATE = stringPreferencesKey("photo_review_state_json")
        val DB_STAMP = stringPreferencesKey("db_bundle_stamp")
    }

    val settingsFlow: Flow<UserSettings> = context.dataStore.data.map { p ->
        val sp = context.getSharedPreferences("phys_prefs", Context.MODE_PRIVATE)
        val stage = p[Keys.STAGE_ID] ?: ""
        UserSettings(
            themeMode = p[Keys.THEME] ?: "auto",
            highContrast = p[Keys.HIGH_CONTRAST] ?: false,
            fontScale = p[Keys.FONT_SCALE] ?: 1.0f,
            eqMask = p[Keys.EQ_MASK] ?: true,
            dailyGoal = p[Keys.DAILY_GOAL] ?: 20,
            aiUrl = p[Keys.AI_URL] ?: "https://api.deepseek.com/chat/completions",
            aiModel = p[Keys.AI_MODEL] ?: "deepseek-chat",
            visionModel = p[Keys.VISION_MODEL] ?: "deepseek-flash",
            aiKeyEncrypted = p[Keys.AI_KEY_ENC] ?: "",
            reminderOn = p[Keys.REMINDER_ON] ?: sp.getBoolean("reminderOn", false),
            reminderHour = p[Keys.REMINDER_HOUR] ?: sp.getInt("reminderHour", 20),
            reminderMinute = p[Keys.REMINDER_MIN] ?: sp.getInt("reminderMinute", 0),
            lastBackupAt = p[Keys.LAST_BACKUP] ?: 0L,
            autoBackupAt = p[Keys.AUTO_BACKUP] ?: 0L,
            onboardingDone = p[Keys.ONBOARDING_DONE] ?: false,
            stageId = stage,
            hideCountdown = p[Keys.HIDE_COUNTDOWN] ?: (stage == "g1"),
            focusBookIds = p[Keys.FOCUS_BOOKS] ?: emptySet(),
            unfinishedSessionJson = p[Keys.UNFINISHED_SESSION] ?: "",
            queuedPhotoMistakeIds = p[Keys.QUEUED_PHOTOS] ?: emptySet(),
            photoReviewStateJson = p[Keys.PHOTO_REVIEW_STATE] ?: "",
            dueQuestionJson = sp.getString("dueQuestionJson", "") ?: "",
            quickAnswersJson = sp.getString("quickAnswersJson", "[]") ?: "[]"
        )
    }

    suspend fun getDbBundleStamp(): String = context.dataStore.data.first()[Keys.DB_STAMP] ?: ""

    suspend fun setDbBundleStamp(stamp: String) {
        context.dataStore.edit { it[Keys.DB_STAMP] = stamp }
    }

    suspend fun setThemeMode(mode: String) {
        context.dataStore.edit { it[Keys.THEME] = mode }
    }

    suspend fun setHighContrast(on: Boolean) {
        context.dataStore.edit { it[Keys.HIGH_CONTRAST] = on }
    }

    suspend fun setFontScale(scale: Float) {
        context.dataStore.edit { it[Keys.FONT_SCALE] = scale.coerceIn(0.88f, 1.32f) }
    }

    suspend fun setEqMask(on: Boolean) {
        context.dataStore.edit { it[Keys.EQ_MASK] = on }
    }

    suspend fun setDailyGoal(goal: Int) {
        val g = goal.coerceIn(1, 200)
        context.dataStore.edit { it[Keys.DAILY_GOAL] = g }
        context.getSharedPreferences("phys_prefs", Context.MODE_PRIVATE).edit().putInt("dailyGoal", g).apply()
    }

    suspend fun saveAiConfig(url: String, model: String, visionModel: String, plainKey: String) {
        val encrypted = if (plainKey.isBlank()) "" else KeystoreCrypto.encrypt(plainKey.trim())
        context.dataStore.edit {
            it[Keys.AI_URL] = url.trim().ifEmpty { "https://api.deepseek.com/chat/completions" }
            it[Keys.AI_MODEL] = model.trim().ifEmpty { "deepseek-chat" }
            it[Keys.VISION_MODEL] = visionModel.trim().ifEmpty { "deepseek-flash" }
            if (plainKey.isNotBlank()) it[Keys.AI_KEY_ENC] = encrypted
        }
    }

    suspend fun clearAiKey() {
        context.dataStore.edit { it[Keys.AI_KEY_ENC] = "" }
    }

    suspend fun setOnboardingDone(done: Boolean) {
        context.dataStore.edit { it[Keys.ONBOARDING_DONE] = done }
    }

    suspend fun saveStageAndFocus(stageId: String, focusBooks: Set<String>) {
        context.dataStore.edit {
            it[Keys.STAGE_ID] = stageId
            it[Keys.FOCUS_BOOKS] = focusBooks
            it[Keys.HIDE_COUNTDOWN] = (stageId == "g1")
        }
    }

    suspend fun setHideCountdown(hide: Boolean) {
        context.dataStore.edit { it[Keys.HIDE_COUNTDOWN] = hide }
    }

    suspend fun saveUnfinishedSession(json: String) {
        context.dataStore.edit { it[Keys.UNFINISHED_SESSION] = json }
    }

    suspend fun clearUnfinishedSession() {
        context.dataStore.edit { it[Keys.UNFINISHED_SESSION] = "" }
    }

    suspend fun setPhotoMistakeQueued(id: String, queued: Boolean) {
        context.dataStore.edit { prefs ->
            val cur = prefs[Keys.QUEUED_PHOTOS] ?: emptySet()
            prefs[Keys.QUEUED_PHOTOS] = if (queued) cur + id else cur - id
        }
    }

    suspend fun getPhotoReviewStateJson(): String =
        context.dataStore.data.first()[Keys.PHOTO_REVIEW_STATE] ?: ""

    suspend fun setPhotoReviewSchedule(id: String, dueAt: Long, stage: Int = 0) {
        context.dataStore.edit { prefs ->
            val curMap = com.qingcheng.physics.domain.engine.PhotoMistakeHelper
                .parseReviewSchedule(prefs[Keys.PHOTO_REVIEW_STATE] ?: "")
                .toMutableMap()
            curMap[id] = com.qingcheng.physics.domain.engine.PhotoReviewMeta(dueAt = dueAt, stage = stage)
            prefs[Keys.PHOTO_REVIEW_STATE] = com.qingcheng.physics.domain.engine.PhotoMistakeHelper
                .serializeReviewSchedule(curMap)
            val qSet = prefs[Keys.QUEUED_PHOTOS] ?: emptySet()
            prefs[Keys.QUEUED_PHOTOS] = qSet + id
        }
    }

    suspend fun removePhotoReviewSchedule(id: String) {
        context.dataStore.edit { prefs ->
            val curMap = com.qingcheng.physics.domain.engine.PhotoMistakeHelper
                .parseReviewSchedule(prefs[Keys.PHOTO_REVIEW_STATE] ?: "")
                .toMutableMap()
            curMap.remove(id)
            prefs[Keys.PHOTO_REVIEW_STATE] = com.qingcheng.physics.domain.engine.PhotoMistakeHelper
                .serializeReviewSchedule(curMap)
            val qSet = prefs[Keys.QUEUED_PHOTOS] ?: emptySet()
            prefs[Keys.QUEUED_PHOTOS] = qSet - id
        }
    }

    suspend fun replacePhotoReviewStateJson(raw: String, queuedIds: Set<String>) {
        context.dataStore.edit { prefs ->
            prefs[Keys.PHOTO_REVIEW_STATE] = raw
            prefs[Keys.QUEUED_PHOTOS] = queuedIds
        }
    }

    suspend fun updateReminder(on: Boolean, hour: Int, minute: Int) {
        context.dataStore.edit {
            it[Keys.REMINDER_ON] = on
            it[Keys.REMINDER_HOUR] = hour
            it[Keys.REMINDER_MIN] = minute
        }
    }

    suspend fun markManualBackup(ts: Long = System.currentTimeMillis()) {
        context.dataStore.edit { it[Keys.LAST_BACKUP] = ts }
    }

    suspend fun markAutoBackup(ts: Long = System.currentTimeMillis()) {
        context.dataStore.edit { it[Keys.AUTO_BACKUP] = ts }
    }

    fun syncWidgetMeta(due: Int, today: Int, goal: Int, streak: Int) {
        context.getSharedPreferences("phys_prefs", Context.MODE_PRIVATE).edit()
            .putInt("dueCount", due.coerceIn(0, 9999))
            .putInt("todayCount", today.coerceIn(0, 9999))
            .putInt("dailyGoal", goal.coerceIn(1, 500))
            .putInt("streak", streak.coerceIn(0, 9999))
            .apply()
    }
}

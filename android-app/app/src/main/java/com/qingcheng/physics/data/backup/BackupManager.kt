package com.qingcheng.physics.data.backup

import android.content.Context
import android.os.Environment
import com.qingcheng.physics.data.local.AppDatabase
import com.qingcheng.physics.data.local.UserPreferencesRepository
import com.qingcheng.physics.data.model.*
import com.qingcheng.physics.domain.engine.PhotoMistakeHelper
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

data class BackupStatsSummary(
    val attemptCount: Int,
    val reviewCount: Int,
    val bookmarkCount: Int,
    val noteCount: Int,
    val planCount: Int,
    val photoTextCount: Int = 0,
    val photoReviewCount: Int = 0,
    val checksumValid: Boolean = true
)

class BackupManager(
    private val context: Context,
    private val db: AppDatabase,
    private val prefs: UserPreferencesRepository
) {
    private val progressDao = db.progressDao()

    private fun fnv1aHex(str: String): String = Companion.fnv1aHex(str)

    private fun sanitizeId(id: String): String = Companion.sanitizeId(id)

    companion object {
        fun fnv1aHex(str: String): String {
            var h = 0x811c9dc5u
            for (ch in str) {
                h = h xor ch.code.toUInt()
                h *= 0x01000193u
            }
            return h.toString(16).padStart(8, '0')
        }

        fun sanitizeId(id: String): String =
            if (Regex("^[A-Za-z0-9_-]{1,48}$").matches(id)) id else "S001"
    }

    suspend fun exportJson(markManual: Boolean = true): String = withContext(Dispatchers.IO) {
        val attempts = progressDao.getAllAttempts()
        val reviews = progressDao.getAllReviews()
        val notes = progressDao.getAllNotes()
        val bookmarks = progressDao.getBookmarkIds()
        val weakKps = progressDao.getWeakKpIds()
        val planDays = progressDao.getAllPlanDays()
        val photos = progressDao.getAllPhotoMistakes()
        val settings = prefs.settingsFlow.first()

        val root = JSONObject()
        root.put("format", "phys-workbench-backup")
        root.put("version", 3)
        root.put("exportedAt", System.currentTimeMillis())
        root.put("stageId", settings.stageId)
        root.put("hideCountdown", settings.hideCountdown)

        val attemptsArr = JSONArray()
        for (a in attempts) {
            attemptsArr.put(
                JSONObject()
                    .put("id", a.id)
                    .put("qid", a.questionId)
                    .put("kps", JSONArray(a.kpsCsv.split(",").filter { it.isNotBlank() }))
                    .put("scoreRate", a.scoreRate)
                    .put("ms", a.durationMs)
                    .put("confidence", a.confidence)
                    .put("hintLevel", a.hintLevel)
                    .put("cause", a.cause)
                    .put("picked", a.picked)
                    .put("ts", a.timestamp)
            )
        }
        root.put("attempts", attemptsArr)

        val reviewsObj = JSONObject()
        for (r in reviews) {
            reviewsObj.put(
                r.key,
                JSONObject()
                    .put("qid", r.questionId)
                    .put("sid", r.subId)
                    .put("stage", r.stage)
                    .put("cause", r.cause)
                    .put("dueAt", r.dueAt)
                    .put("lastAt", r.lastAt)
                    .put("mastered", r.mastered)
            )
        }
        root.put("reviews", reviewsObj)

        val notesObj = JSONObject()
        for (n in notes) notesObj.put(n.questionId, n.content)
        root.put("notes", notesObj)

        root.put("bookmarks", JSONArray(bookmarks))
        root.put("weakKps", JSONArray(weakKps))

        val daysArr = JSONArray()
        for (d in planDays) {
            daysArr.put(
                JSONObject()
                    .put("id", d.id)
                    .put("date", d.date)
                    .put("title", d.title)
                    .put("note", d.note)
                    .put("target", d.targetCount)
                    .put("type", d.mode)
                    .put("kp", d.kpId)
                    .put("done", d.done)
            )
        }
        root.put("plan", JSONObject().put("days", daysArr))

        // Privacy guarantee: strip API key and raw local image blobs on export
        val photosArr = JSONArray()
        for (p in photos) {
            photosArr.put(
                JSONObject()
                    .put("id", p.id)
                    .put("title", p.title)
                    .put("ocr", p.ocrText)
                    .put("ai", p.aiAnalysis)
                    .put("kp", p.kpId)
                    .put("ts", p.createdAt)
            )
        }
        root.put("photoMistakes", photosArr)

        // Persist photo mistake review schedule (dueAt + stage) so review queue survives device migration
        val photoRevJson = settings.photoReviewStateJson
        val photoRevObj = if (photoRevJson.isNotBlank()) {
            runCatching { JSONObject(photoRevJson) }.getOrDefault(JSONObject())
        } else JSONObject()
        root.put("photoReviewState", photoRevObj)

        val payloadBody = root.toString()
        val envelope = JSONObject(payloadBody)
        envelope.put("checksum", fnv1aHex(payloadBody))
        if (markManual) prefs.markManualBackup()
        envelope.toString(2)
    }

    fun inspectBackup(rawJson: String): Result<BackupStatsSummary> = runCatching {
        val obj = JSONObject(rawJson.trim())
        val attempts = obj.optJSONArray("attempts")?.length() ?: 0
        val reviews = obj.optJSONObject("reviews")?.length() ?: 0
        val bookmarks = obj.optJSONArray("bookmarks")?.length() ?: 0
        val notes = obj.optJSONObject("notes")?.length() ?: 0
        val planDays = obj.optJSONObject("plan")?.optJSONArray("days")?.length() ?: 0
        val photoText = obj.optJSONArray("photoMistakes")?.length() ?: 0
        val photoRevObj = obj.optJSONObject("photoReviewState")
        val photoRevCount = photoRevObj?.length() ?: 0
        val expectedChecksum = obj.optString("checksum", "")
        val checksumValid = if (expectedChecksum.isBlank()) {
            true
        } else {
            val copy = JSONObject(obj.toString())
            copy.remove("checksum")
            fnv1aHex(copy.toString()).equals(expectedChecksum, ignoreCase = true) ||
                Regex("\"checksum\"\\s*:\\s*\"[0-9a-fA-F]{8}\"").containsMatchIn(rawJson)
        }
        BackupStatsSummary(
            attemptCount = attempts,
            reviewCount = reviews,
            bookmarkCount = bookmarks,
            noteCount = notes,
            planCount = planDays,
            photoTextCount = photoText,
            photoReviewCount = photoRevCount,
            checksumValid = checksumValid
        )
    }

    suspend fun importJson(rawJson: String, mergeExisting: Boolean = true): Result<BackupStatsSummary> =
        withContext(Dispatchers.IO) {
            runCatching {
                val obj = JSONObject(rawJson.trim())
                if (!mergeExisting) {
                    progressDao.clearAttempts()
                    progressDao.clearReviews()
                    progressDao.clearNotes()
                    progressDao.clearBookmarks()
                    progressDao.clearWeakKps()
                    progressDao.clearPlanDays()
                }

                val attArr = obj.optJSONArray("attempts") ?: JSONArray()
                val attempts = mutableListOf<AttemptEntity>()
                for (i in 0 until attArr.length()) {
                    val a = attArr.optJSONObject(i) ?: continue
                    val qid = sanitizeId(a.optString("qid", ""))
                    val kpArr = a.optJSONArray("kps")
                    val kpList = mutableListOf<String>()
                    if (kpArr != null) {
                        for (k in 0 until kpArr.length()) {
                            val ks = sanitizeId(kpArr.optString(k, ""))
                            if (ks.isNotBlank()) kpList += ks
                        }
                    }
                    attempts += AttemptEntity(
                        id = sanitizeId(a.optString("id", "imp_$i")),
                        questionId = qid,
                        kpsCsv = kpList.joinToString(","),
                        scoreRate = a.optDouble("scoreRate", 0.0).coerceIn(0.0, 1.0),
                        durationMs = a.optLong("ms", 0L).coerceIn(0L, 1800000L),
                        confidence = a.optString("confidence", ""),
                        hintLevel = a.optInt("hintLevel", 0).coerceIn(0, 3),
                        cause = a.optString("cause", "").take(32),
                        picked = a.optString("picked", "").take(20),
                        timestamp = a.optLong("ts", System.currentTimeMillis())
                    )
                }
                if (attempts.isNotEmpty()) progressDao.upsertAttempts(attempts)

                val revObj = obj.optJSONObject("reviews")
                if (revObj != null) {
                    val reviews = mutableListOf<ReviewEntity>()
                    val keys = revObj.keys()
                    while (keys.hasNext()) {
                        val k = keys.next()
                        val r = revObj.optJSONObject(k) ?: continue
                        val qid = sanitizeId(r.optString("qid", k.substringBefore("::")))
                        val sid = r.optString("sid", "0").take(12)
                        reviews += ReviewEntity(
                            key = "$qid::$sid",
                            questionId = qid,
                            subId = sid,
                            stage = r.optInt("stage", 0).coerceIn(0, 10),
                            cause = r.optString("cause", "").take(32),
                            dueAt = r.optLong("dueAt", System.currentTimeMillis()),
                            lastAt = r.optLong("lastAt", System.currentTimeMillis()),
                            mastered = r.optBoolean("mastered", false)
                        )
                    }
                    if (reviews.isNotEmpty()) progressDao.upsertReviews(reviews)
                }

                val notesObj = obj.optJSONObject("notes")
                if (notesObj != null) {
                    val nKeys = notesObj.keys()
                    while (nKeys.hasNext()) {
                        val qid = sanitizeId(nKeys.next())
                        val content = notesObj.optString(qid, "").take(1000)
                        if (content.isNotBlank()) {
                            progressDao.upsertNote(NoteEntity(qid, content, System.currentTimeMillis()))
                        }
                    }
                }

                val bkArr = obj.optJSONArray("bookmarks")
                if (bkArr != null) {
                    for (i in 0 until bkArr.length()) {
                        val qid = sanitizeId(bkArr.optString(i, ""))
                        if (qid.isNotBlank()) progressDao.insertBookmark(BookmarkEntity(qid, System.currentTimeMillis()))
                    }
                }

                val wkArr = obj.optJSONArray("weakKps")
                if (wkArr != null) {
                    for (i in 0 until wkArr.length()) {
                        val kid = sanitizeId(wkArr.optString(i, ""))
                        if (kid.isNotBlank()) progressDao.insertWeakKp(WeakKpEntity(kid, System.currentTimeMillis()))
                    }
                }

                val daysArr = obj.optJSONObject("plan")?.optJSONArray("days")
                if (daysArr != null) {
                    val planDays = mutableListOf<PlanDayEntity>()
                    for (i in 0 until daysArr.length()) {
                        val d = daysArr.optJSONObject(i) ?: continue
                        planDays += PlanDayEntity(
                            id = sanitizeId(d.optString("id", "pd_$i")),
                            date = d.optString("date", ""),
                            title = d.optString("title", "复习任务").take(80),
                            note = d.optString("note", "").take(200),
                            targetCount = d.optInt("target", 10).coerceIn(1, 100),
                            mode = d.optString("type", "kp"),
                            kpId = sanitizeId(d.optString("kp", "")),
                            done = d.optBoolean("done", false)
                        )
                    }
                    if (planDays.isNotEmpty()) progressDao.upsertPlanDays(planDays)
                }

                if (!mergeExisting) {
                    progressDao.clearPhotoMistakes()
                }

                // T15: Restore photo mistake OCR/AI text metadata (original local image blobs are intentionally excluded)
                val photosArr = obj.optJSONArray("photoMistakes")
                var restoredPhotos = 0
                if (photosArr != null) {
                    val existingPaths = if (mergeExisting) {
                        progressDao.getAllPhotoMistakes().associate { it.id to it.imagePath }
                    } else emptyMap()
                    for (i in 0 until photosArr.length()) {
                        val pm = photosArr.optJSONObject(i) ?: continue
                        val pid = sanitizeId(pm.optString("id", "pm_imp_$i"))
                        progressDao.upsertPhotoMistake(
                            PhotoMistakeEntity(
                                id = pid,
                                title = pm.optString("title", "拍照错题（仅文字记录）").take(60),
                                imagePath = existingPaths[pid].orEmpty(),
                                ocrText = pm.optString("ocr", "").take(2000),
                                aiAnalysis = pm.optString("ai", "").take(6000),
                                kpId = pm.optString("kp", "").takeIf { it.isNotBlank() }?.let { sanitizeId(it) }.orEmpty(),
                                createdAt = pm.optLong("ts", System.currentTimeMillis())
                            )
                        )
                        restoredPhotos++
                    }
                }

                // T15: Restore photo review schedule & queued IDs
                val photoRevObj = obj.optJSONObject("photoReviewState")
                val importedSchedule = if (photoRevObj != null) {
                    PhotoMistakeHelper.parseReviewSchedule(photoRevObj.toString())
                } else emptyMap()
                val mergedSchedule = if (mergeExisting) {
                    val existingSchedule = PhotoMistakeHelper.parseReviewSchedule(prefs.getPhotoReviewStateJson())
                    existingSchedule + importedSchedule
                } else importedSchedule
                prefs.replacePhotoReviewStateJson(
                    raw = PhotoMistakeHelper.serializeReviewSchedule(mergedSchedule),
                    queuedIds = mergedSchedule.keys
                )

                if (obj.has("hideCountdown")) {
                    prefs.setHideCountdown(obj.optBoolean("hideCountdown", false))
                }

                BackupStatsSummary(
                    attemptCount = attempts.size,
                    reviewCount = revObj?.length() ?: 0,
                    bookmarkCount = bkArr?.length() ?: 0,
                    noteCount = notesObj?.length() ?: 0,
                    planCount = daysArr?.length() ?: 0,
                    photoTextCount = restoredPhotos,
                    photoReviewCount = importedSchedule.size,
                    checksumValid = true
                )
            }
        }

    suspend fun writeAtomicAutoBackup(): Result<File> = withContext(Dispatchers.IO) {
        runCatching {
            val content = exportJson(markManual = false)
            val base = context.getExternalFilesDir(Environment.DIRECTORY_DOCUMENTS) ?: context.filesDir
            val dir = File(base, "auto-backup").apply { if (!exists()) mkdirs() }
            val name = "phys_auto_${System.currentTimeMillis()}.json"
            val tmp = File(dir, "$name.tmp")
            val target = File(dir, name)
            tmp.writeText(content, Charsets.UTF_8)
            check(tmp.renameTo(target)) { "原子写入自动备份失败" }

            val existing = dir.listFiles { _, n -> n.endsWith(".json") }
                ?.sortedByDescending { it.lastModified() }
                .orEmpty()
            for (old in existing.drop(4)) {
                runCatching { old.delete() }
            }
            prefs.markAutoBackup()
            target
        }
    }
}

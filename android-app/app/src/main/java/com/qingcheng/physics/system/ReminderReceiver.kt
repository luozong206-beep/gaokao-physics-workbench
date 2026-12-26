package com.qingcheng.physics.system

import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.app.RemoteInput
import androidx.core.content.ContextCompat
import com.qingcheng.physics.MainActivity
import com.qingcheng.physics.R
import org.json.JSONArray
import org.json.JSONObject
import java.util.Calendar

class ReminderReceiver : BroadcastReceiver() {

    override fun onReceive(context: Context, intent: Intent) {
        when (intent.action) {
            ACTION_QUICK_ANSWER -> handleQuickAnswer(context, intent)
            ACTION_DONE_MARK -> handleMarkDone(context, intent)
            else -> {
                showDailyReminderNotification(context)
                val sp = context.getSharedPreferences("phys_prefs", Context.MODE_PRIVATE)
                if (sp.getBoolean("reminderOn", false)) {
                    schedule(
                        context,
                        sp.getInt("reminderHour", 20),
                        sp.getInt("reminderMinute", 0)
                    )
                }
            }
        }
    }

    private fun handleQuickAnswer(context: Context, intent: Intent) {
        val bundle = RemoteInput.getResultsFromIntent(intent) ?: return
        val reply = bundle.getCharSequence(KEY_QUICK_TEXT)?.toString()?.trim().orEmpty()
        val qid = intent.getStringExtra(EXTRA_QID).orEmpty()
        if (reply.isNotEmpty() && qid.isNotEmpty()) {
            appendQuickAnswer(context, qid, reply, "quick")
        }
        NotificationManagerCompat.from(context).cancel(NOTIF_ID)
    }

    private fun handleMarkDone(context: Context, intent: Intent) {
        val qid = intent.getStringExtra(EXTRA_QID).orEmpty()
        if (qid.isNotEmpty()) {
            appendQuickAnswer(context, qid, "已在通知栏标记复盘过关", "done")
        }
        NotificationManagerCompat.from(context).cancel(NOTIF_ID)
    }

    private fun appendQuickAnswer(context: Context, qid: String, text: String, action: String) {
        val sp = context.getSharedPreferences("phys_prefs", Context.MODE_PRIVATE)
        val arr = runCatching {
            JSONArray(sp.getString("quickAnswersJson", "[]") ?: "[]")
        }.getOrElse { JSONArray() }
        arr.put(
            JSONObject()
                .put("qid", qid)
                .put("text", text)
                .put("action", action)
                .put("ts", System.currentTimeMillis())
        )
        sp.edit().putString("quickAnswersJson", arr.toString()).apply()
    }

    companion object {
        const val CHANNEL_ID = "phys_daily_review"
        const val NOTIF_ID = 4201
        const val REQ_ALARM = 4200
        const val ACTION_DAILY_ALARM = "com.qingcheng.physics.ACTION_DAILY_ALARM"
        const val ACTION_QUICK_ANSWER = "com.qingcheng.physics.ACTION_QUICK_ANSWER"
        const val ACTION_DONE_MARK = "com.qingcheng.physics.ACTION_DONE_MARK"
        const val KEY_QUICK_TEXT = "key_quick_reply"
        const val EXTRA_QID = "extra_qid"

        fun ensureChannel(context: Context) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
                val channel = NotificationChannel(
                    CHANNEL_ID,
                    "每日物理错题复盘提醒",
                    NotificationManager.IMPORTANCE_DEFAULT
                ).apply {
                    description = "提醒艾宾浩斯到期错题与今日目标进度"
                }
                nm.createNotificationChannel(channel)
            }
        }

        fun schedule(context: Context, hour: Int, minute: Int) {
            val h = hour.coerceIn(0, 23)
            val m = minute.coerceIn(0, 59)
            context.getSharedPreferences("phys_prefs", Context.MODE_PRIVATE).edit()
                .putBoolean("reminderOn", true)
                .putInt("reminderHour", h)
                .putInt("reminderMinute", m)
                .apply()

            val cal = Calendar.getInstance().apply {
                set(Calendar.HOUR_OF_DAY, h)
                set(Calendar.MINUTE, m)
                set(Calendar.SECOND, 0)
                set(Calendar.MILLISECOND, 0)
                if (timeInMillis <= System.currentTimeMillis() + 5_000L) {
                    add(Calendar.DAY_OF_YEAR, 1)
                }
            }

            val am = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
            val pi = alarmPendingIntent(context)
            am.setInexactRepeating(
                AlarmManager.RTC_WAKEUP,
                cal.timeInMillis,
                AlarmManager.INTERVAL_DAY,
                pi
            )
        }

        fun cancel(context: Context) {
            context.getSharedPreferences("phys_prefs", Context.MODE_PRIVATE).edit()
                .putBoolean("reminderOn", false)
                .apply()
            val am = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
            am.cancel(alarmPendingIntent(context))
        }

        private fun alarmPendingIntent(context: Context): PendingIntent {
            val intent = Intent(context, ReminderReceiver::class.java).apply {
                action = ACTION_DAILY_ALARM
            }
            return PendingIntent.getBroadcast(
                context,
                REQ_ALARM,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
        }

        fun showDailyReminderNotification(context: Context) {
            ensureChannel(context)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
                ContextCompat.checkSelfPermission(context, android.Manifest.permission.POST_NOTIFICATIONS) !=
                PackageManager.PERMISSION_GRANTED
            ) {
                return
            }

            val sp = context.getSharedPreferences("phys_prefs", Context.MODE_PRIVATE)
            val due = sp.getInt("dueCount", 0)
            val today = sp.getInt("todayCount", 0)
            val goal = sp.getInt("dailyGoal", 20).coerceAtLeast(1)
            val dueQJson = sp.getString("dueQuestionJson", "") ?: ""
            val dueObj = runCatching {
                if (dueQJson.isNotBlank()) JSONObject(dueQJson) else null
            }.getOrNull()
            val qid = dueObj?.optString("id", "").orEmpty()
            val stem = dueObj?.optString("stem", "").orEmpty()

            val title = if (due > 0) "待复盘错题 $due 题 · 今日 $today/$goal" else "每日物理精进打卡"
            val body = if (stem.isNotBlank()) {
                "【$qid】${stem.take(72)}…"
            } else if (due > 0) {
                "你有 $due 道到期错题等待回忆关键公式，花 5 分钟完成本日闭环。"
            } else {
                "今日目标 $today/$goal 题，保持节奏就能稳步提分。"
            }

            val openIntent = Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
                putExtra(PhysWidgetProvider.EXTRA_START_DUE, due > 0)
                if (qid.isNotBlank()) putExtra(EXTRA_QID, qid)
            }
            val openPi = PendingIntent.getActivity(
                context,
                4202,
                openIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )

            val builder = NotificationCompat.Builder(context, CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_splash_logo)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(NotificationCompat.BigTextStyle().bigText(body))
                .setContentIntent(openPi)
                .setAutoCancel(true)
                .setPriority(NotificationCompat.PRIORITY_DEFAULT)

            if (qid.isNotBlank()) {
                val remoteInput = RemoteInput.Builder(KEY_QUICK_TEXT)
                    .setLabel("默写关键公式 / 易错点…")
                    .build()
                val replyIntent = Intent(context, ReminderReceiver::class.java).apply {
                    action = ACTION_QUICK_ANSWER
                    putExtra(EXTRA_QID, qid)
                }
                val mutableFlags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_MUTABLE
                } else {
                    PendingIntent.FLAG_UPDATE_CURRENT
                }
                val replyPi = PendingIntent.getBroadcast(context, 4203, replyIntent, mutableFlags)
                builder.addAction(
                    NotificationCompat.Action.Builder(0, "快记思路", replyPi)
                        .addRemoteInput(remoteInput)
                        .build()
                )

                val doneIntent = Intent(context, ReminderReceiver::class.java).apply {
                    action = ACTION_DONE_MARK
                    putExtra(EXTRA_QID, qid)
                }
                val donePi = PendingIntent.getBroadcast(
                    context,
                    4204,
                    doneIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
                )
                builder.addAction(0, "标为已复盘", donePi)
            }

            NotificationManagerCompat.from(context).notify(NOTIF_ID, builder.build())
        }
    }
}

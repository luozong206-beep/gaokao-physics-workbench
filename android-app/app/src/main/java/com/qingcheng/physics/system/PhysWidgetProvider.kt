package com.qingcheng.physics.system

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.widget.RemoteViews
import com.qingcheng.physics.MainActivity
import com.qingcheng.physics.R

class PhysWidgetProvider : AppWidgetProvider() {

    override fun onUpdate(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetIds: IntArray
    ) {
        for (appWidgetId in appWidgetIds) {
            updateWidget(context, appWidgetManager, appWidgetId)
        }
    }

    companion object {
        const val EXTRA_START_DUE = "extra_start_due"

        fun updateAll(context: Context) {
            val manager = AppWidgetManager.getInstance(context)
            val ids = manager.getAppWidgetIds(ComponentName(context, PhysWidgetProvider::class.java))
            if (ids.isEmpty()) return
            for (id in ids) {
                updateWidget(context, manager, id)
            }
        }

        fun updateWidget(
            context: Context,
            appWidgetManager: AppWidgetManager,
            appWidgetId: Int
        ) {
            val sp = context.getSharedPreferences("phys_prefs", Context.MODE_PRIVATE)
            val due = sp.getInt("dueCount", 0)
            val today = sp.getInt("todayCount", 0)
            val goal = sp.getInt("dailyGoal", 20).coerceAtLeast(1)
            val streak = sp.getInt("streak", 0)

            val views = RemoteViews(context.packageName, R.layout.widget_phys)
            views.setTextViewText(R.id.widget_streak, "连胜 $streak 天")
            views.setTextViewText(
                R.id.widget_due,
                if (due > 0) "待复习错题：$due 题" else "今日错题已清零"
            )
            views.setTextViewText(
                R.id.widget_progress,
                "今日目标：$today / $goal 题 · 点开开始复习"
            )

            val launchIntent = Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
                if (due > 0) putExtra(EXTRA_START_DUE, true)
            }
            val pending = PendingIntent.getActivity(
                context,
                appWidgetId,
                launchIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            views.setOnClickPendingIntent(R.id.widget_root, pending)
            appWidgetManager.updateAppWidget(appWidgetId, views)
        }
    }
}

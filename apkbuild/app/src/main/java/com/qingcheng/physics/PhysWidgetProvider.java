package com.qingcheng.physics;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.widget.RemoteViews;

/**
 * 桌面小部件：展示待复习错题数、今日做题进度与连续打卡天数，点开直达复习。
 */
public class PhysWidgetProvider extends AppWidgetProvider {
    @Override
    public void onUpdate(Context ctx, AppWidgetManager mgr, int[] ids) {
        for (int id : ids) {
            updateOne(ctx, mgr, id);
        }
    }

    static void updateAll(Context ctx) {
        try {
            AppWidgetManager mgr = AppWidgetManager.getInstance(ctx);
            if (mgr == null) return;
            int[] ids = mgr.getAppWidgetIds(new ComponentName(ctx, PhysWidgetProvider.class));
            if (ids != null && ids.length > 0) {
                for (int id : ids) updateOne(ctx, mgr, id);
            }
        } catch (Exception ignored) {
        }
    }

    private static void updateOne(Context ctx, AppWidgetManager mgr, int widgetId) {
        try {
            SharedPreferences sp = ctx.getSharedPreferences("phys_prefs", Context.MODE_PRIVATE);
            int due = sp.getInt("dueCount", 0);
            int today = sp.getInt("todayCount", 0);
            int goal = sp.getInt("dailyGoal", 20);
            int streak = sp.getInt("streak", 0);

            RemoteViews rv = new RemoteViews(ctx.getPackageName(), R.layout.widget_phys);
            rv.setTextViewText(R.id.widget_streak, "连胜 " + streak + " 天");
            rv.setTextViewText(R.id.widget_due, due > 0 ? ("待复习错题：" + due + " 题") : "到期错题已清零 ✓");
            rv.setTextViewText(R.id.widget_progress, "今日进度：" + today + " / " + goal + " 题 · 点开开始");

            Intent open = new Intent(ctx, MainActivity.class);
            open.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            open.putExtra("open", due > 0 ? "mistakes" : "home");
            int flags = PendingIntent.FLAG_UPDATE_CURRENT;
            if (Build.VERSION.SDK_INT >= 23) flags |= PendingIntent.FLAG_IMMUTABLE;
            PendingIntent pi = PendingIntent.getActivity(ctx, 3100 + widgetId, open, flags);
            rv.setOnClickPendingIntent(R.id.widget_root, pi);
            mgr.updateAppWidget(widgetId, rv);
        } catch (Exception ignored) {
        }
    }
}

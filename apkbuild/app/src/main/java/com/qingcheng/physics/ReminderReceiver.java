package com.qingcheng.physics;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.RemoteInput;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.Bundle;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.Calendar;

/**
 * 每日复习提醒（含通知栏直接答题 + 结果即时反馈）。
 * 用 setInexactRepeating 而不是精确闹钟：不需要 SCHEDULE_EXACT_ALARM 权限，
 * 系统在 Doze 下最多延迟几分钟，对“每天提醒”足够。
 */
public class ReminderReceiver extends BroadcastReceiver {
    private static final String CHANNEL = "phys_daily_reminder";
    private static final int NOTIFY_ID = 2001;
    private static final int REQ = 2001;
    private static final String ACTION_QUICK_REPLY = "com.qingcheng.physics.ACTION_QUICK_REPLY";
    private static final String KEY_REPLY = "quick_ans";

    @Override
    public void onReceive(Context ctx, Intent intent) {
        try {
            if (intent != null && ACTION_QUICK_REPLY.equals(intent.getAction())) {
                handleQuickReply(ctx, intent);
                return;
            }
            NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return;
            ensureChannel(nm);

            SharedPreferences sp = ctx.getSharedPreferences("phys_prefs", Context.MODE_PRIVATE);
            int due = sp.getInt("dueCount", 0);
            String qJson = sp.getString("dueQuestionJson", "");
            JSONObject qObj = null;
            if (qJson != null && !qJson.isEmpty()) {
                try { qObj = new JSONObject(qJson); } catch (Exception ignored) {}
            }

            Intent open = new Intent(ctx, MainActivity.class);
            open.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            open.putExtra("open","mistakes");   // 点通知直接进错题本
            if (qObj != null && qObj.has("qid")) {
                open.putExtra("openQid", qObj.optString("qid", ""));
            }
            int flags = PendingIntent.FLAG_UPDATE_CURRENT;
            if (Build.VERSION.SDK_INT >= 23) flags |= PendingIntent.FLAG_IMMUTABLE;
            PendingIntent pi = PendingIntent.getActivity(ctx, REQ, open, flags);

            Notification.Builder b = Build.VERSION.SDK_INT >= 26
                    ? new Notification.Builder(ctx, CHANNEL)
                    : new Notification.Builder(ctx);

            String title = due > 0 ? ("今天有 " + due + " 道错题到期") : "今天的物理复习还没做";
            String text = due > 0 ? "10 分钟就能清完，点开直接进错题本" : "花 10 分钟清掉到期错题，比刷 50 道新题更有效";
            b.setSmallIcon(R.drawable.ic_notify)
                    .setContentTitle(title)
                    .setContentText(text)
                    .setAutoCancel(true)
                    .setContentIntent(pi);

            if (qObj != null && qObj.optString("stem", "").length() > 0) {
                String stem = qObj.optString("stem", "");
                JSONArray opts = qObj.optJSONArray("opts");
                StringBuilder big = new StringBuilder();
                if (due > 0) big.append("到期 ").append(due).append(" 题 · ");
                big.append("每日一题：").append(stem);
                if (opts != null && opts.length() > 0) {
                    String letters = "ABCDEFG";
                    for (int k = 0; k < opts.length() && k < 5; k++) {
                        big.append("\n").append(letters.charAt(k)).append(". ").append(opts.optString(k, ""));
                    }
                }
                b.setStyle(new Notification.BigTextStyle().bigText(big.toString()));

                if (Build.VERSION.SDK_INT >= 20 && qObj.optString("ans", "").length() > 0) {
                    Intent replyIntent = new Intent(ctx, ReminderReceiver.class);
                    replyIntent.setAction(ACTION_QUICK_REPLY);
                    replyIntent.putExtra("qid", qObj.optString("qid", ""));
                    replyIntent.putExtra("ans", qObj.optString("ans", ""));
                    int rFlags = PendingIntent.FLAG_UPDATE_CURRENT;
                    if (Build.VERSION.SDK_INT >= 31) rFlags |= PendingIntent.FLAG_MUTABLE;
                    PendingIntent rPi = PendingIntent.getBroadcast(ctx, REQ + 1, replyIntent, rFlags);
                    RemoteInput ri = new RemoteInput.Builder(KEY_REPLY)
                            .setLabel("输入选项字母（如 A 或 AC）直接提交")
                            .build();
                    Notification.Action act = new Notification.Action.Builder(
                            R.drawable.ic_notify, "通知栏答这题", rPi)
                            .addRemoteInput(ri)
                            .build();
                    b.addAction(act);
                }
            }
            nm.notify(NOTIFY_ID, b.build());
        } catch (Exception ignored) {
            // 通知失败不应影响应用本身
        }
    }

    private void handleQuickReply(Context ctx, Intent intent) {
        try {
            Bundle results = Build.VERSION.SDK_INT >= 20 ? RemoteInput.getResultsFromIntent(intent) : null;
            if (results == null) return;
            CharSequence raw = results.getCharSequence(KEY_REPLY);
            String qid = intent.getStringExtra("qid");
            String ans = intent.getStringExtra("ans");
            if (raw == null || qid == null || qid.isEmpty()) return;

            String normPicked = normalizeLetters(raw.toString());
            String normAns = normalizeLetters(ans == null ? "" : ans);
            boolean correct = !normPicked.isEmpty() && normPicked.equals(normAns);

            SharedPreferences sp = ctx.getSharedPreferences("phys_prefs", Context.MODE_PRIVATE);
            JSONArray arr;
            try { arr = new JSONArray(sp.getString("quickAnswersJson", "[]")); }
            catch (Exception e) { arr = new JSONArray(); }
            JSONObject rec = new JSONObject();
            rec.put("qid", qid);
            rec.put("picked", normPicked);
            rec.put("correct", correct);
            rec.put("ts", System.currentTimeMillis());
            arr.put(rec);
            int due = sp.getInt("dueCount", 0);
            if (correct && due > 0) due--;
            sp.edit().putString("quickAnswersJson", arr.toString()).putInt("dueCount", due).apply();
            PhysWidgetProvider.updateAll(ctx);

            NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return;
            ensureChannel(nm);

            Intent open = new Intent(ctx, MainActivity.class);
            open.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            open.putExtra("open", "mistakes");
            open.putExtra("openQid", qid);
            int flags = PendingIntent.FLAG_UPDATE_CURRENT;
            if (Build.VERSION.SDK_INT >= 23) flags |= PendingIntent.FLAG_IMMUTABLE;
            PendingIntent pi = PendingIntent.getActivity(ctx, REQ + 2, open, flags);

            Notification.Builder b = Build.VERSION.SDK_INT >= 26
                    ? new Notification.Builder(ctx, CHANNEL)
                    : new Notification.Builder(ctx);
            String fbTitle = correct ? "✅ 通知栏作答正确！" : "❌ 再看一眼解析（选了 " + (normPicked.isEmpty() ? "空" : normPicked) + "）";
            String fbBody = correct
                    ? "已记录到学习进度并顺延复习间隔。"
                    : "正确答案是 " + normAns + "。点开直接查看解析与动态演示。";
            b.setSmallIcon(R.drawable.ic_notify)
                    .setContentTitle(fbTitle)
                    .setContentText(fbBody)
                    .setAutoCancel(true)
                    .setContentIntent(pi);
            nm.notify(NOTIFY_ID, b.build());
        } catch (Exception ignored) {
        }
    }

    private static String normalizeLetters(String s) {
        if (s == null) return "";
        String up = s.toUpperCase();
        boolean[] seen = new boolean[7];
        for (int i = 0; i < up.length(); i++) {
            char c = up.charAt(i);
            if (c >= 'A' && c <= 'G') seen[c - 'A'] = true;
        }
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < 7; i++) if (seen[i]) sb.append((char) ('A' + i));
        return sb.toString();
    }

    private static void ensureChannel(NotificationManager nm) {
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel c = new NotificationChannel(CHANNEL, "每日复习提醒", NotificationManager.IMPORTANCE_DEFAULT);
            c.setDescription("每天提醒完成当天的物理复习");
            nm.createNotificationChannel(c);
        }
    }

    /** 开启/关闭每日提醒，并把设置写入 SharedPreferences（开机后据此恢复）。 */
    static void schedule(Context ctx, int hour, int minute, boolean on) {
        SharedPreferences sp = ctx.getSharedPreferences("phys_prefs", Context.MODE_PRIVATE);
        sp.edit().putBoolean("reminderOn", on)
                .putInt("reminderHour", hour)
                .putInt("reminderMinute", minute)
                .apply();

        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        Intent i = new Intent(ctx, ReminderReceiver.class);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= 23) flags |= PendingIntent.FLAG_IMMUTABLE;
        PendingIntent pi = PendingIntent.getBroadcast(ctx, REQ, i, flags);
        if (!on) {
            am.cancel(pi);
            return;
        }
        Calendar c = Calendar.getInstance();
        c.set(Calendar.HOUR_OF_DAY, Math.max(0, Math.min(23, hour)));
        c.set(Calendar.MINUTE, Math.max(0, Math.min(59, minute)));
        c.set(Calendar.SECOND, 0);
        c.set(Calendar.MILLISECOND, 0);
        if (c.getTimeInMillis() <= System.currentTimeMillis()) c.add(Calendar.DAY_OF_YEAR, 1);
        am.setInexactRepeating(AlarmManager.RTC_WAKEUP, c.getTimeInMillis(), AlarmManager.INTERVAL_DAY, pi);
    }

    /** 开机后按已保存的设置恢复闹钟。 */
    static void restore(Context ctx) {
        SharedPreferences sp = ctx.getSharedPreferences("phys_prefs", Context.MODE_PRIVATE);
        if (sp.getBoolean("reminderOn", false)) {
            schedule(ctx, sp.getInt("reminderHour", 20), sp.getInt("reminderMinute", 0), true);
        }
    }
}

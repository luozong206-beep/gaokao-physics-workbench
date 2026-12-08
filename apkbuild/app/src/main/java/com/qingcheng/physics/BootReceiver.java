package com.qingcheng.physics;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** 重启后闹钟会被系统清空，这里按用户设置恢复每日提醒。 */
public class BootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context ctx, Intent intent) {
        try {
            if (Intent.ACTION_BOOT_COMPLETED.equals(intent.getAction())
                    || Intent.ACTION_MY_PACKAGE_REPLACED.equals(intent.getAction())) {
                ReminderReceiver.restore(ctx);
            }
        } catch (Exception ignored) {
        }
    }
}

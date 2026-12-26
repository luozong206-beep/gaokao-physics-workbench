package com.qingcheng.physics.system

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val action = intent.action ?: return
        if (action == Intent.ACTION_BOOT_COMPLETED || action == Intent.ACTION_MY_PACKAGE_REPLACED) {
            val sp = context.getSharedPreferences("phys_prefs", Context.MODE_PRIVATE)
            if (sp.getBoolean("reminderOn", false)) {
                val hour = sp.getInt("reminderHour", 20)
                val minute = sp.getInt("reminderMinute", 0)
                ReminderReceiver.schedule(context, hour, minute)
            }
            PhysWidgetProvider.updateAll(context)
        }
    }
}

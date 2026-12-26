package com.qingcheng.physics

import android.content.Context
import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import com.google.android.play.core.splitcompat.SplitCompat
import com.qingcheng.physics.core.designsystem.PhysicsPaperTheme
import com.qingcheng.physics.system.PhysWidgetProvider
import com.qingcheng.physics.system.ReminderReceiver
import com.qingcheng.physics.ui.AppViewModel
import com.qingcheng.physics.ui.navigation.PhysicsNavHost

data class DeepLinkLaunch(
    val startDueReview: Boolean = false,
    val questionId: String? = null,
    val seq: Long = 0L
)

class MainActivity : ComponentActivity() {
    private var deepLink by mutableStateOf(DeepLinkLaunch())

    override fun attachBaseContext(newBase: Context) {
        super.attachBaseContext(newBase)
        SplitCompat.installActivity(this)
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        parseLaunchIntent(intent)

        val appContainer = (application as PhysicsApp).container
        setContent {
            val vm: AppViewModel = viewModel(
                factory = AppViewModel.factory(appContainer)
            )
            val themeCfg by vm.themeConfig.collectAsStateWithLifecycle()

            LaunchedEffect(deepLink.seq) {
                if (deepLink.seq > 0L) {
                    vm.handleDeepLink(deepLink)
                }
            }

            val isDark = when (themeCfg.themeMode) {
                "dark" -> true
                "light" -> false
                else -> isSystemInDarkTheme()
            }

            DisposableEffect(isDark) {
                val style = if (isDark) {
                    SystemBarStyle.dark(android.graphics.Color.TRANSPARENT)
                } else {
                    SystemBarStyle.light(android.graphics.Color.TRANSPARENT, android.graphics.Color.TRANSPARENT)
                }
                enableEdgeToEdge(statusBarStyle = style, navigationBarStyle = style)
                onDispose {}
            }

            PhysicsPaperTheme(
                darkTheme = isDark,
                highContrast = themeCfg.highContrast,
                fontScale = themeCfg.fontScale
            ) {
                PhysicsNavHost(vm = vm)
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        parseLaunchIntent(intent)
    }

    private fun parseLaunchIntent(intent: Intent?) {
        if (intent == null) return
        val startDue = intent.getBooleanExtra(PhysWidgetProvider.EXTRA_START_DUE, false)
        val qid = intent.getStringExtra(ReminderReceiver.EXTRA_QID)?.takeIf { it.isNotBlank() }
        if (startDue || qid != null) {
            deepLink = DeepLinkLaunch(
                startDueReview = startDue,
                questionId = qid,
                seq = System.currentTimeMillis()
            )
        }
    }
}

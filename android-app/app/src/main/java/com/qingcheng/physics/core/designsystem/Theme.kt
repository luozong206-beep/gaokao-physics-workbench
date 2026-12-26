package com.qingcheng.physics.core.designsystem

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.sp

@Composable
fun PhysicsPaperTheme(
    darkTheme: Boolean = isSystemInDarkTheme(),
    highContrast: Boolean = false,
    fontScale: Float = 1.0f,
    content: @Composable () -> Unit
) {
    val base = if (darkTheme) DarkPaperColors else LightPaperColors
    val palette = if (!highContrast) base else {
        base.copy(
            inkPrimary = if (darkTheme) Color.White else Color.Black,
            inkMuted = if (darkTheme) Color(0xFFD7DCEA) else Color(0xFF2E2A24),
            hairlineBorder = if (darkTheme) Color(0xFF56617A) else Color(0xFF8C8272)
        )
    }

    val m3Scheme = if (darkTheme) {
        darkColorScheme(
            primary = palette.penBlue,
            onPrimary = Color(0xFF0D111D),
            secondary = palette.penGreen,
            background = palette.paper,
            onBackground = palette.inkPrimary,
            surface = palette.surface,
            onSurface = palette.inkPrimary,
            surfaceVariant = palette.referencePaper,
            onSurfaceVariant = palette.inkMuted,
            outline = palette.hairlineBorder,
            error = palette.penRed
        )
    } else {
        lightColorScheme(
            primary = palette.penBlue,
            onPrimary = Color.White,
            secondary = palette.penGreen,
            background = palette.paper,
            onBackground = palette.inkPrimary,
            surface = palette.surface,
            onSurface = palette.inkPrimary,
            surfaceVariant = palette.referencePaper,
            onSurfaceVariant = palette.inkMuted,
            outline = palette.hairlineBorder,
            error = palette.penRed
        )
    }

    val currentDensity = LocalDensity.current
    val clampedSystemScale = currentDensity.fontScale.coerceIn(0.90f, 1.12f)
    val appScale = fontScale.coerceIn(0.88f, 1.25f)
    val effectiveFontScale = (clampedSystemScale * appScale).coerceIn(0.85f, 1.22f)

    val typo = Typography(
        headlineMedium = TextStyle(fontSize = 20.sp, fontWeight = FontWeight.Bold, lineHeight = 26.sp, letterSpacing = (-0.4).sp, color = palette.inkPrimary),
        titleLarge = TextStyle(fontSize = 17.sp, fontWeight = FontWeight.Bold, lineHeight = 23.sp, letterSpacing = (-0.25).sp, color = palette.inkPrimary),
        titleMedium = TextStyle(fontSize = 14.5.sp, fontWeight = FontWeight.SemiBold, lineHeight = 20.sp, color = palette.inkPrimary),
        titleSmall = TextStyle(fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold, lineHeight = 19.sp, color = palette.inkPrimary),
        bodyLarge = TextStyle(fontSize = 14.sp, lineHeight = 21.sp, color = palette.inkPrimary),
        bodyMedium = TextStyle(fontSize = 13.5.sp, lineHeight = 20.sp, color = palette.inkPrimary),
        bodySmall = TextStyle(fontSize = 12.sp, lineHeight = 17.sp, color = palette.inkMuted),
        labelLarge = TextStyle(fontSize = 13.sp, fontWeight = FontWeight.SemiBold, lineHeight = 18.sp, color = palette.inkPrimary),
        labelMedium = TextStyle(fontSize = 11.5.sp, fontWeight = FontWeight.Medium, lineHeight = 15.sp, color = palette.inkMuted),
        labelSmall = TextStyle(fontSize = 10.5.sp, fontWeight = FontWeight.Medium, lineHeight = 14.sp, color = palette.inkMuted)
    )

    CompositionLocalProvider(
        LocalDensity provides Density(density = currentDensity.density, fontScale = effectiveFontScale),
        LocalPaperColors provides palette
    ) {
        MaterialTheme(
            colorScheme = m3Scheme,
            typography = typo,
            content = content
        )
    }
}

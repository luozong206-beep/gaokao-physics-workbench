package com.qingcheng.physics.core.designsystem

import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color

@Immutable
data class PaperColors(
    val isDark: Boolean,
    val paper: Color,
    val surface: Color,
    val surfaceSubtle: Color,
    val referencePaper: Color,
    val inkPrimary: Color,
    val inkMuted: Color,
    val hairlineBorder: Color,
    val penBlue: Color,
    val penBlueDeep: Color,
    val penIndigo: Color,
    val penBlueSoft: Color,
    val penRed: Color,
    val penRedSoft: Color,
    val penGreen: Color,
    val penGreenSoft: Color,
    val penAmber: Color,
    val penAmberSoft: Color,
    val glassTopBar: Color,
    val obsidianStart: Color,
    val obsidianEnd: Color,
    val accentCyan: Color,
    val accentGold: Color
)

val LightPaperColors = PaperColors(
    isDark = false,
    paper = Color(0xFFF6F4EF),
    surface = Color(0xFFFFFFFF),
    surfaceSubtle = Color(0xFFEEECE5),
    referencePaper = Color(0xFFEDF2FB),
    inkPrimary = Color(0xFF141820),
    inkMuted = Color(0xFF666D7A),
    hairlineBorder = Color(0xFFE6E1D6),
    penBlue = Color(0xFF1D4ED8),
    penBlueDeep = Color(0xFF1E3A8A),
    penIndigo = Color(0xFF4338CA),
    penBlueSoft = Color(0x171D4ED8),
    penRed = Color(0xFFBE123C),
    penRedSoft = Color(0x16BE123C),
    penGreen = Color(0xFF0F766E),
    penGreenSoft = Color(0x160F766E),
    penAmber = Color(0xFFB45309),
    penAmberSoft = Color(0x18D97706),
    glassTopBar = Color(0xF0F6F4EF),
    obsidianStart = Color(0xFF0E1525),
    obsidianEnd = Color(0xFF1D2B44),
    accentCyan = Color(0xFF38BDF8),
    accentGold = Color(0xFFF59E0B)
)

val DarkPaperColors = PaperColors(
    isDark = true,
    paper = Color(0xFF0A0E17),
    surface = Color(0xFF121826),
    surfaceSubtle = Color(0xFF1A2234),
    referencePaper = Color(0xFF151F33),
    inkPrimary = Color(0xFFF3F1EC),
    inkMuted = Color(0xFF94A3B8),
    hairlineBorder = Color(0xFF232D42),
    penBlue = Color(0xFF60A5FA),
    penBlueDeep = Color(0xFF3B82F6),
    penIndigo = Color(0xFF818CF8),
    penBlueSoft = Color(0x2660A5FA),
    penRed = Color(0xFFFB7185),
    penRedSoft = Color(0x22FB7185),
    penGreen = Color(0xFF2DD4BF),
    penGreenSoft = Color(0x222DD4BF),
    penAmber = Color(0xFFFBBF24),
    penAmberSoft = Color(0x22FBBF24),
    glassTopBar = Color(0xEB0A0E17),
    obsidianStart = Color(0xFF11192C),
    obsidianEnd = Color(0xFF1E2B48),
    accentCyan = Color(0xFF38BDF8),
    accentGold = Color(0xFFFBBF24)
)

val LocalPaperColors = staticCompositionLocalOf { LightPaperColors }

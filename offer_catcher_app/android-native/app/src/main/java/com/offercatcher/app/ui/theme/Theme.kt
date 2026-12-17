package com.offercatcher.app.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp

val Ink = Color(0xFF191B20)
val Ink2 = Color(0xFF2B2E36)
val Accent = Color(0xFF5157F6)
val AccentSoft = Color(0xFFEEF0FF)
val Paper = Color(0xFFF5F6F8)
val SurfaceWhite = Color(0xFFFFFFFF)
val Surface2 = Color(0xFFF1F3F7)
val Line = Color(0xFFE4E7EE)
val TextMuted = Color(0xFF6B7280)
val TextSubtle = Color(0xFF8A90A0)
val Coach = Color(0xFF16855B)
val CoachSoft = Color(0xFFE7F5EE)
val Danger = Color(0xFFD64545)
val DangerSoft = Color(0xFFFFF3F2)
val DangerLine = Color(0xFFF3C6C3)
val Warn = Color(0xFFB36B00)
val JobTone = Color(0xFF29465E)
val JobSoft = Color(0xFFEEF3F8)
val CodeBg = Color(0xFF171A21)
val CodeText = Color(0xFFE6E9F0)

private val Colors = lightColorScheme(
    primary = Accent,
    onPrimary = Color.White,
    primaryContainer = AccentSoft,
    onPrimaryContainer = Ink,
    secondary = Ink,
    onSecondary = Color.White,
    background = Paper,
    onBackground = Ink,
    surface = SurfaceWhite,
    onSurface = Ink,
    surfaceVariant = Surface2,
    onSurfaceVariant = TextMuted,
    outline = Line,
    outlineVariant = Line,
    error = Danger,
    onError = Color.White,
    errorContainer = DangerSoft,
    onErrorContainer = Danger,
)

private val AppTypography = Typography(
    bodyLarge = TextStyle(fontSize = 15.sp, lineHeight = 24.sp, color = Ink),
    bodyMedium = TextStyle(fontSize = 14.sp, lineHeight = 22.sp, color = Ink),
    bodySmall = TextStyle(fontSize = 12.sp, lineHeight = 18.sp, color = TextMuted),
    titleMedium = TextStyle(fontSize = 16.sp, lineHeight = 22.sp, fontWeight = FontWeight.SemiBold, color = Ink),
    titleSmall = TextStyle(fontSize = 14.sp, lineHeight = 20.sp, fontWeight = FontWeight.SemiBold, color = Ink),
    labelMedium = TextStyle(fontSize = 12.sp, lineHeight = 16.sp, fontWeight = FontWeight.Medium, color = TextMuted),
    labelSmall = TextStyle(fontSize = 11.sp, lineHeight = 14.sp, fontWeight = FontWeight.Medium, color = TextSubtle),
)

@Composable
fun OfferCatcherTheme(content: @Composable () -> Unit) {
    MaterialTheme(colorScheme = Colors, typography = AppTypography, content = content)
}

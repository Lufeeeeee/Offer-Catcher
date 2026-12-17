package com.offercatcher.app.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.offercatcher.app.agents.InterviewEngine
import com.offercatcher.app.data.GapItem
import com.offercatcher.app.data.ReportSummary
import com.offercatcher.app.data.RoundSummary
import com.offercatcher.app.ui.theme.Accent
import com.offercatcher.app.ui.theme.Ink
import com.offercatcher.app.ui.theme.Line
import com.offercatcher.app.ui.theme.Surface2
import com.offercatcher.app.ui.theme.TextMuted
import com.offercatcher.app.ui.theme.TextSubtle

private val GAP_COLORS = listOf(Color(0xFFD97757), Color(0xFFE0A458), Color(0xFF6F8FC9), Color(0xFF8C7BC6))

/** 五维能力雷达图（Canvas 绘制，对应网页 RadarChart）。 */
@Composable
fun RadarChart(scores: Map<String, Int>, modifier: Modifier = Modifier) {
    val values = InterviewEngine.DIMENSIONS.map { (scores[it.first] ?: 0).coerceIn(0, 100) }
    Column(modifier = modifier) {
        Canvas(modifier = Modifier.fillMaxWidth().height(190.dp)) {
            val side = minOf(size.width, size.height)
            val center = Offset(size.width / 2f, size.height / 2f)
            val radius = side * 0.36f
            fun pt(index: Int, value: Float): Offset {
                val angle = -Math.PI / 2 + (index * 2 * Math.PI) / 5
                return Offset(center.x + value * radius * kotlin.math.cos(angle).toFloat(), center.y + value * radius * kotlin.math.sin(angle).toFloat())
            }
            // 网格环
            for (ring in listOf(20, 40, 60, 80, 100)) {
                val path = Path()
                for (i in 0 until 5) {
                    val p = pt(i, ring / 100f)
                    if (i == 0) path.moveTo(p.x, p.y) else path.lineTo(p.x, p.y)
                }
                path.close()
                drawPath(path, Color(0xFFE3E6F0), style = Stroke(width = 1.dp.toPx()))
            }
            // 轴线
            for (i in 0 until 5) {
                val p = pt(i, 1f)
                drawLine(Color(0xFFE3E6F0), center, p, strokeWidth = 1.dp.toPx())
            }
            // 数据多边形
            val dataPath = Path()
            for (i in 0 until 5) {
                val p = pt(i, values[i] / 100f)
                if (i == 0) dataPath.moveTo(p.x, p.y) else dataPath.lineTo(p.x, p.y)
            }
            dataPath.close()
            drawPath(dataPath, Color(0x2E5158F6))
            drawPath(dataPath, Accent, style = Stroke(width = 2.dp.toPx(), join = StrokeJoin.Round))
            for (i in 0 until 5) {
                drawCircle(Accent, radius = 3.2.dp.toPx(), center = pt(i, values[i] / 100f))
            }
        }
        // 维度标签与数值
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            InterviewEngine.DIMENSIONS.forEachIndexed { i, (_, label) ->
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Text(label, fontSize = 10.sp, color = TextMuted)
                    Text("${values[i]}", fontSize = 11.sp, fontWeight = FontWeight.SemiBold, color = Ink)
                }
            }
        }
    }
}

/** 五维能力条（对应 DimensionBars）。 */
@Composable
fun DimensionBars(scores: Map<String, Int>) {
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        InterviewEngine.DIMENSIONS.forEach { (key, label) ->
            val value = (scores[key] ?: 0).coerceIn(0, 100)
            val tone = when { value >= 75 -> Color(0xFF16855B); value >= 60 -> Color(0xFFB36B00); else -> Color(0xFFD64545) }
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(label, fontSize = 12.sp, color = TextMuted, modifier = Modifier.width(56.dp))
                Box(Modifier.weight(1f).height(8.dp).clip(RoundedCornerShape(4.dp)).background(Surface2)) {
                    Box(Modifier.fillMaxWidth(value / 100f).height(8.dp).clip(RoundedCornerShape(4.dp)).background(tone))
                }
                Spacer(Modifier.width(8.dp))
                Text("$value", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = Ink, modifier = Modifier.width(26.dp))
            }
        }
    }
}

/** 逐轮回答质量趋势折线图（对应 TrendChart）。 */
@Composable
fun TrendChart(series: List<Int>, assisted: Set<Int> = emptySet(), modifier: Modifier = Modifier) {
    val points = InterviewEngine.trendPoints(series)
    if (points.isEmpty()) return
    Canvas(modifier = modifier.fillMaxWidth().height(150.dp)) {
        val sx = size.width / 340f
        val sy = size.height / 150f
        fun x(v: Float) = v * sx
        fun y(v: Float) = v * sy
        // 网格与刻度
        for (v in listOf(0, 25, 50, 75, 100)) {
            val yy = y(118f - (v / 100f) * 100f)
            drawLine(Color(0xFFEDEFF5), Offset(x(42f), yy), Offset(x(312f), yy), strokeWidth = 1.dp.toPx())
        }
        // 面积
        val area = Path().apply {
            moveTo(x(points.first().x), y(118f))
            points.forEach { lineTo(x(it.x), y(it.y)) }
            lineTo(x(points.last().x), y(118f))
            close()
        }
        drawPath(area, Color(0x1A5158F6))
        // 折线
        val line = Path().apply {
            points.forEachIndexed { i, p -> if (i == 0) moveTo(x(p.x), y(p.y)) else lineTo(x(p.x), y(p.y)) }
        }
        drawPath(line, Accent, style = Stroke(width = 2.2.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round))
        // 数据点
        points.forEach { p ->
            val center = Offset(x(p.x), y(p.y))
            drawCircle(Color.White, radius = 4.dp.toPx(), center = center)
            drawCircle(if (p.round in assisted) Color(0xFF9AA0AE) else Accent, radius = 4.dp.toPx(), center = center, style = Stroke(width = 2.dp.toPx()))
        }
    }
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceEvenly) {
        points.forEach { p ->
            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                Text("${p.score}", fontSize = 11.sp, fontWeight = FontWeight.SemiBold, color = Ink)
                Text("第${p.round}轮", fontSize = 10.sp, color = TextMuted)
            }
        }
    }
}

/** 回答不足分布环形图（对应 GapDonut + GapsList）。 */
@Composable
fun GapDonut(gaps: List<GapItem>, totalMissing: Int) {
    val segments = gaps.take(4)
    val sum = gaps.sumOf { it.missing }.coerceAtLeast(1)
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        Box(contentAlignment = Alignment.Center, modifier = Modifier.size(112.dp)) {
            Canvas(Modifier.size(112.dp)) {
                val stroke = 14.dp.toPx()
                val inset = stroke / 2
                val arcSize = Size(size.width - stroke, size.height - stroke)
                drawArc(Color(0xFFEEF0F6), 0f, 360f, false, Offset(inset, inset), arcSize, style = Stroke(stroke))
                var start = -90f
                segments.forEachIndexed { index, item ->
                    val sweep = (item.missing.toFloat() / sum) * 360f
                    if (sweep > 0f) {
                        drawArc(GAP_COLORS[index % GAP_COLORS.size], start, sweep, false, Offset(inset, inset), arcSize, style = Stroke(stroke))
                    }
                    start += sweep
                }
            }
            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                Text("$totalMissing", fontSize = 18.sp, fontWeight = FontWeight.Bold, color = Ink)
                Text("处缺口", fontSize = 10.sp, color = TextMuted)
            }
        }
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(5.dp)) {
            segments.forEachIndexed { index, item ->
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Box(Modifier.size(8.dp).clip(CircleShape).background(GAP_COLORS[index % GAP_COLORS.size]))
                    Spacer(Modifier.width(6.dp))
                    Text(item.label, fontSize = 12.sp, color = Ink, modifier = Modifier.weight(1f), maxLines = 1)
                    Text("${item.missing}/${item.total} 轮", fontSize = 10.sp, color = TextSubtle)
                    Spacer(Modifier.width(6.dp))
                    Text("${item.pct}%", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = Ink)
                }
            }
        }
    }
}

/** 完整复盘可视化：五维雷达 + 能力条、逐轮质量趋势、回答不足分布。 */
@Composable
fun ReportVisuals(report: ReportSummary, rounds: List<RoundSummary>, modifier: Modifier = Modifier) {
    Column(modifier = modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        if (report.scores.isNotEmpty()) {
            Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(Color.White).padding(12.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text("能力画像雷达", fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = Ink, modifier = Modifier.weight(1f))
                    SoftChip("综合 ${report.overall} / 100", com.offercatcher.app.ui.theme.AccentSoft, Accent)
                }
                RadarChart(report.scores)
                Spacer(Modifier.height(8.dp))
                DimensionBars(report.scores)
                val sorted = InterviewEngine.DIMENSIONS.map { (key, label) -> label to (report.scores[key] ?: 0) }.sortedBy { it.second }
                Spacer(Modifier.height(6.dp))
                Text("最强项：${sorted.last().first} ${sorted.last().second} 分", fontSize = 11.sp, color = Color(0xFF16855B))
                sorted.take(2).filter { it.second < 75 }.forEach { (label, value) ->
                    Text("优先改进：$label $value 分", fontSize = 11.sp, color = Color(0xFFB36B00))
                }
            }
        }
        val series = if (report.roundScores.isNotEmpty()) report.roundScores else rounds.map { it.qualityScore }
        if (series.isNotEmpty()) {
            Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(Color.White).padding(12.dp)) {
                Text("逐轮回答质量", fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = Ink)
                Spacer(Modifier.height(4.dp))
                TrendChart(series, rounds.filter { it.assisted }.map { it.round }.toSet())
                val note = if (series.size > 1) "最高 ${series.max()} 分 · 最低 ${series.min()} 分；灰点表示 AI 代答轮次。" else "本场只记录了 1 轮有效回答。"
                Text(note, fontSize = 11.sp, color = TextSubtle, modifier = Modifier.padding(top = 4.dp))
            }
        }
        if (report.gapTotal > 0) {
            Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(Color.White).padding(12.dp)) {
                Text("回答不足分布", fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = Ink)
                Spacer(Modifier.height(8.dp))
                if (report.gaps.isNotEmpty()) {
                    GapDonut(report.gaps, report.gaps.sumOf { it.missing })
                    Text("按 ${report.gapTotal} 轮回答逐项核对「未体现」的比例。优先补占比最高的缺口，再重练对应轮次。", fontSize = 11.sp, color = TextSubtle, modifier = Modifier.padding(top = 8.dp), lineHeight = 16.sp)
                } else {
                    Text("各轮回答都覆盖了练习标准中的关键要素，继续保持。", fontSize = 12.sp, color = TextMuted)
                }
            }
        }
    }
}

/** 会话内精简版：五维雷达 + 逐轮趋势 + 主要不足（对应 MiniReportCharts）。 */
@Composable
fun MiniReportCharts(scores: Map<String, Int>, rounds: List<RoundSummary>, modifier: Modifier = Modifier) {
    val series = if (rounds.isEmpty()) emptyList() else rounds.map { it.qualityScore }
    val (gapTotal, gaps) = InterviewEngine.gapProfile(rounds)
    Column(modifier = modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        if (scores.isNotEmpty()) {
            Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(Color.White.copy(alpha = 0.7f)).padding(10.dp)) {
                Text("五维能力", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = Ink)
                RadarChart(scores)
                DimensionBars(scores)
                val weak = InterviewEngine.DIMENSIONS.map { (key, label) -> label to (scores[key] ?: 0) }.sortedBy { it.second }.take(2).filter { it.second < 75 }
                if (weak.isNotEmpty()) Text("优先改进：" + weak.joinToString("、") { "${it.first}（${it.second}）" }, fontSize = 11.sp, color = Color(0xFFB36B00), modifier = Modifier.padding(top = 4.dp))
            }
        }
        if (series.size > 1) {
            Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(Color.White.copy(alpha = 0.7f)).padding(10.dp)) {
                Text("逐轮质量趋势", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = Ink)
                TrendChart(series, rounds.filter { it.assisted }.map { it.round }.toSet())
            }
        }
        if (gapTotal > 0 && gaps.isNotEmpty()) {
            Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(Color.White.copy(alpha = 0.7f)).padding(10.dp)) {
                Text("主要不足", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = Ink)
                Spacer(Modifier.height(4.dp))
                gaps.take(4).forEachIndexed { index, item ->
                    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(vertical = 2.dp)) {
                        Box(Modifier.size(8.dp).clip(CircleShape).background(GAP_COLORS[index % GAP_COLORS.size]))
                        Spacer(Modifier.width(6.dp))
                        Text(item.label, fontSize = 12.sp, color = Ink, modifier = Modifier.weight(1f), maxLines = 1)
                        Text("${item.missing}/${item.total} 轮", fontSize = 10.sp, color = TextSubtle)
                        Spacer(Modifier.width(6.dp))
                        Text("${item.pct}%", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = Ink)
                    }
                }
            }
        }
    }
}

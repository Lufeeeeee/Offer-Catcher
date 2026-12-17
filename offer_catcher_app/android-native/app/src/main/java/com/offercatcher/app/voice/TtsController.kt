package com.offercatcher.app.voice

import android.content.Context
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import java.util.Locale

/** 原生语音朗读（TextToSpeech）：用于朗读面试官题目与回答。 */
class TtsController(context: Context) {
    private var tts: TextToSpeech? = null
    private var ready = false
    private var pending: Triple<String, Float, Float>? = null
    private var pendingGender: String? = null
    private var selectedGender: String = "female"
    private val _speaking = MutableStateFlow(false)
    val speaking: StateFlow<Boolean> = _speaking

    init {
        try {
            tts = TextToSpeech(context.applicationContext) { status ->
                if (status == TextToSpeech.SUCCESS) {
                    val engine = tts
                    if (engine != null) {
                        val lang = engine.setLanguage(Locale.SIMPLIFIED_CHINESE)
                        if (lang == TextToSpeech.LANG_MISSING_DATA || lang == TextToSpeech.LANG_NOT_SUPPORTED) {
                            engine.setLanguage(Locale.CHINESE)
                        }
                        engine.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
                            override fun onStart(utteranceId: String?) { _speaking.value = true }
                            override fun onDone(utteranceId: String?) { _speaking.value = false }
                            @Deprecated("Deprecated in Java")
                            override fun onError(utteranceId: String?) { _speaking.value = false }
                            override fun onError(utteranceId: String?, errorCode: Int) { _speaking.value = false }
                            override fun onStop(utteranceId: String?, interrupted: Boolean) { _speaking.value = false }
                        })
                        ready = true
                        selectVoice(pendingGender ?: selectedGender)
                        pending?.let { (text, rate, pitch) ->
                            pending = null
                            speakNow(text, rate, pitch)
                        }
                    }
                }
            }
        } catch (e: Exception) {
            tts = null
        }
    }

    /** 朗读：gender = female/male，tier 用于语气强弱；不同性别选不同系统音色并微调音高语速，避免机械感。 */
    fun speak(text: String, rate: Float = 1.0f, gender: String = "female", tier: Int = 2) {
        val clean = cleanText(text)
        if (clean.isEmpty()) return
        val male = gender == "male"
        val pitch = if (male) 0.88f else 1.08f
        val pace = (if (male) 0.94f else 1.0f) * when { tier >= 4 -> 0.95f; tier == 3 -> 0.97f; tier == 1 -> 1.03f; else -> 1f }
        if (selectedGender != gender) selectVoice(gender)
        if (ready) speakNow(clean, rate * pace, pitch) else { pending = Triple(clean, rate * pace, pitch); pendingGender = gender }
    }

    private fun cleanText(text: String): String = text
        .replace(Regex("[#*`>_~]"), "")
        .replace("**", "")
        .replace(Regex("\\s+"), " ")
        .trim()

    // 从系统 TTS 引擎的中文音色里按性别挑选：优先名字带性别标识的音色，否则用默认音色 + 音高区分。
    private fun selectVoice(gender: String) {
        selectedGender = gender
        val engine = tts ?: return
        try {
            val voices = engine.voices ?: return
            val zh = voices.filter { v ->
                val lang = v.locale?.toLanguageTag()?.lowercase() ?: ""
                lang.startsWith("zh") && !v.isNetworkConnectionRequired
            }.ifEmpty { voices.filter { it.locale?.language == "zh" } }
            if (zh.isEmpty()) return
            val maleRe = Regex("(kangkang|yunxi|yunyang|yunjian|yunfeng|yunye|yunhao|yunze|male|男|康康|云希|云扬|云健|云枫|云野)", RegexOption.IGNORE_CASE)
            val femaleRe = Regex("(huihui|xiaoxiao|xiaoyi|yaoyao|yunxia|xiaohan|xiaomeng|xiaomo|xiaoqiu|xiaorui|xiaoshuang|xiaoxuan|xiaoyan|xiaoyou|xiaozhen|tingting|meijia|female|女|晓晓|晓伊|慧慧|瑶瑶|婷婷)", RegexOption.IGNORE_CASE)
            val wantMale = gender == "male"
            val scored = zh.map { v ->
                val name = (v.name ?: "") + " " + (v.features?.toString() ?: "")
                val female = femaleRe.containsMatchIn(name)
                val male = maleRe.containsMatchIn(name)
                var score = 0
                if (wantMale) { if (male && !female) score += 10 else if (female && !male) score -= 10 }
                else { if (female && !male) score += 10 else if (male && !female) score -= 10 }
                if (v.quality >= android.speech.tts.Voice.QUALITY_HIGH) score += 3
                if (v.locale?.country.equals("CN", true)) score += 2
                v to score
            }.sortedByDescending { it.second }
            scored.firstOrNull()?.first?.let { engine.voice = it }
        } catch (_: Exception) { /* 选不到音色时继续使用默认音色 */ }
    }

    private fun speakNow(text: String, rate: Float, pitch: Float) {
        try {
            tts?.setSpeechRate(rate.coerceIn(0.5f, 2.0f))
            tts?.setPitch(pitch.coerceIn(0.5f, 2.0f))
            tts?.speak(text, TextToSpeech.QUEUE_FLUSH, null, "oc-${System.currentTimeMillis()}")
        } catch (_: Exception) {
            _speaking.value = false
        }
    }

    fun stop() {
        pending = null
        try { tts?.stop() } catch (_: Exception) {}
        _speaking.value = false
    }

    fun shutdown() {
        try { tts?.stop(); tts?.shutdown() } catch (_: Exception) {}
        tts = null
        ready = false
    }
}

package com.offercatcher.app.voice

import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer

/** 原生语音识别（SpeechRecognizer）：把转写结果交回草稿，不自动发送。 */
class SpeechRecognizerManager(private val context: Context) : RecognitionListener {
    private var recognizer: SpeechRecognizer? = null
    private var onPartial: ((String) -> Unit)? = null
    private var onFinal: ((String, String?) -> Unit)? = null
    private var partial = ""
    private var settled = false

    val available: Boolean get() = SpeechRecognizer.isRecognitionAvailable(context)

    fun start(onPartial: (String) -> Unit, onFinal: (String, String?) -> Unit) {
        cancel()
        if (!available) {
            onFinal("", "unsupported")
            return
        }
        this.onPartial = onPartial
        this.onFinal = onFinal
        partial = ""
        settled = false
        try {
            val rec = SpeechRecognizer.createSpeechRecognizer(context)
            recognizer = rec
            rec.setRecognitionListener(this)
            val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                putExtra(RecognizerIntent.EXTRA_LANGUAGE, "zh-CN")
                putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
                putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
                putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, context.packageName)
            }
            rec.startListening(intent)
        } catch (e: Exception) {
            finish("", "audio-capture")
        }
    }

    fun stop() {
        try { recognizer?.stopListening() } catch (_: Exception) {}
    }

    fun cancel() {
        settled = true
        val rec = recognizer
        recognizer = null
        onPartial = null
        onFinal = null
        if (rec != null) {
            try { rec.cancel() } catch (_: Exception) {}
            try { rec.destroy() } catch (_: Exception) {}
        }
    }

    private fun finish(text: String, code: String?) {
        if (settled) return
        settled = true
        val cb = onFinal
        onPartial = null
        onFinal = null
        val rec = recognizer
        recognizer = null
        if (rec != null) {
            try { rec.destroy() } catch (_: Exception) {}
        }
        cb?.invoke(text, code)
    }

    override fun onReadyForSpeech(params: Bundle?) {}
    override fun onBeginningOfSpeech() {}
    override fun onRmsChanged(rmsdB: Float) {}
    override fun onBufferReceived(buffer: ByteArray?) {}
    override fun onEndOfSpeech() {}

    override fun onError(error: Int) {
        val code = when (error) {
            SpeechRecognizer.ERROR_AUDIO -> "audio-capture"
            SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> "not-allowed"
            SpeechRecognizer.ERROR_NETWORK, SpeechRecognizer.ERROR_NETWORK_TIMEOUT, SpeechRecognizer.ERROR_SERVER -> "network"
            SpeechRecognizer.ERROR_NO_MATCH, SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> "no-speech"
            SpeechRecognizer.ERROR_RECOGNIZER_BUSY -> "busy"
            else -> "unknown"
        }
        finish(partial, code)
    }

    override fun onResults(results: Bundle?) {
        val list = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
        val text = list?.firstOrNull()?.trim().orEmpty().ifEmpty { partial.trim() }
        finish(text, if (text.isEmpty()) "no-speech" else null)
    }

    override fun onPartialResults(partialResults: Bundle?) {
        val list = partialResults?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
        val text = list?.firstOrNull()?.trim().orEmpty()
        if (text.isNotEmpty()) {
            partial = text
            onPartial?.invoke(text)
        }
    }

    override fun onEvent(eventType: Int, params: Bundle?) {}
}

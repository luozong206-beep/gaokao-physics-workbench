package com.qingcheng.physics.core.audio

import android.content.Context
import android.content.Intent
import android.speech.RecognizerIntent
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import java.util.Locale

enum class TtsPlayState { IDLE, SPEAKING, ERROR }

class SpeechAndAudioManager(private val appContext: Context) {
    private var tts: TextToSpeech? = null
    @Volatile private var ready = false
    private var pendingText: String? = null
    private var pendingRate: Float = 1.0f

    private val _state = MutableStateFlow(TtsPlayState.IDLE)
    val state: StateFlow<TtsPlayState> = _state.asStateFlow()

    fun isSttAvailable(): Boolean = runCatching {
        val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
        intent.resolveActivity(appContext.packageManager) != null
    }.getOrDefault(false)

    fun createVoiceInputIntent(prompt: String = "请清晰说出物理思路或讲解内容…"): Intent {
        return Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
            putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            putExtra(RecognizerIntent.EXTRA_LANGUAGE, "zh-CN")
            putExtra(RecognizerIntent.EXTRA_PROMPT, prompt)
        }
    }

    fun speak(rawText: String, rate: Float = 1.0f) {
        val clean = sanitizeForSpeech(rawText)
        if (clean.isEmpty()) return
        val clampedRate = rate.coerceIn(0.6f, 1.8f)
        if (tts == null) {
            pendingText = clean
            pendingRate = clampedRate
            tts = TextToSpeech(appContext) { status ->
                if (status == TextToSpeech.SUCCESS) {
                    ready = true
                    runCatching {
                        val res = tts?.setLanguage(Locale.CHINA)
                        if (res == TextToSpeech.LANG_MISSING_DATA || res == TextToSpeech.LANG_NOT_SUPPORTED) {
                            tts?.setLanguage(Locale.CHINESE)
                        }
                        tts?.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
                            override fun onStart(utteranceId: String?) { _state.value = TtsPlayState.SPEAKING }
                            override fun onDone(utteranceId: String?) { _state.value = TtsPlayState.IDLE }
                            @Deprecated("Deprecated in Java")
                            override fun onError(utteranceId: String?) { _state.value = TtsPlayState.ERROR }
                        })
                    }
                    pendingText?.let { txt ->
                        pendingText = null
                        doSpeak(txt, pendingRate)
                    }
                } else {
                    _state.value = TtsPlayState.ERROR
                }
            }
        } else if (ready) {
            doSpeak(clean, clampedRate)
        } else {
            pendingText = clean
            pendingRate = clampedRate
        }
    }

    fun stopSpeak() {
        pendingText = null
        runCatching { tts?.stop() }
        _state.value = TtsPlayState.IDLE
    }

    fun shutdown() {
        runCatching {
            tts?.stop()
            tts?.shutdown()
            tts = null
        }
    }

    private fun doSpeak(text: String, rate: Float) {
        runCatching {
            tts?.setSpeechRate(rate)
            tts?.speak(text, TextToSpeech.QUEUE_FLUSH, null, "phys_tts_main")
        }.onFailure {
            _state.value = TtsPlayState.ERROR
        }
    }

    companion object {
        fun sanitizeForSpeech(raw: String): String {
            return raw
                .replace(Regex("\\\\frac\\{([^{}]+)\\}\\{([^{}]+)\\}"), "$1 除以 $2")
                .replace(Regex("\\\\[A-Za-z]+"), " ")
                .replace(Regex("[{}\\\\$^_]"), " ")
                .replace(Regex("\\s+"), " ")
                .trim()
        }
    }
}

package com.offercatcher.app;

import android.Manifest;
import android.content.Intent;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * 原生语音插件：为 Android WebView 提供语音识别（SpeechRecognizer）与语音朗读（TextToSpeech）。
 * WebView 默认不支持 Web Speech API，这里通过 Capacitor 桥向网页端暴露统一的语音能力。
 */
@CapacitorPlugin(
    name = "Speech",
    permissions = {
        @Permission(alias = "microphone", strings = { Manifest.permission.RECORD_AUDIO })
    }
)
public class SpeechPlugin extends Plugin implements RecognitionListener {
    private SpeechRecognizer recognizer;
    private TextToSpeech tts;
    private Handler mainHandler;
    private boolean ttsReady = false;
    private boolean ttsFailed = false;
    private int ttsInitAttempts = 0;
    private int ttsGeneration = 0;
    private String pendingText = null;
    private String pendingUtteranceId = null;
    private float pendingRate = 1f;
    private float pendingPitch = 1f;
    private float pendingVolume = 1f;
    private String pendingGender = "female";
    private String selectedGender = "female";
    private boolean recognitionActive = false;
    private boolean sessionEnded = false;

    @Override
    public void load() {
        mainHandler = new Handler(Looper.getMainLooper());
        mainHandler.post(this::initTts);
    }

    // 初始化系统 TTS。部分机型初始化回调可能早于构造函数赋值，统一 post 到主线程后再处理；
    // 首次失败时重试一次（引擎可能尚未就绪），仍失败才向前端回报错误，避免前端一直等待。
    private void initTts() {
        if (ttsInitAttempts >= 3) {
            ttsFailed = true;
            ttsReady = false;
            flushPendingError();
            return;
        }
        ttsInitAttempts++;
        final int generation = ++ttsGeneration;
        try {
            if (tts != null) {
                try {
                    tts.shutdown();
                } catch (Exception ignored) {}
                tts = null;
            }
            ttsReady = false;
            tts = new TextToSpeech(getContext().getApplicationContext(), status -> {
                if (mainHandler != null) mainHandler.post(() -> onTtsInit(status, generation));
            });
        } catch (Exception error) {
            tts = null;
            ttsFailed = true;
            flushPendingError();
        }
    }

    private void onTtsInit(int status, int generation) {
        if (generation != ttsGeneration) return;
        if (status != TextToSpeech.SUCCESS || tts == null) {
            initTts();
            return;
        }
        ttsFailed = false;
        applyChineseLanguage();
        try {
            tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                @Override
                public void onStart(String utteranceId) {
                    emitSpeech("speakStart", utteranceId);
                }

                @Override
                public void onDone(String utteranceId) {
                    emitSpeech("speakDone", utteranceId);
                }

                @Override
                public void onError(String utteranceId) {
                    emitSpeech("speakError", utteranceId);
                }

                @Override
                public void onError(String utteranceId, int errorCode) {
                    emitSpeech("speakError", utteranceId);
                }

                @Override
                public void onStop(String utteranceId, boolean interrupted) {
                    // 停止由 JS 侧 stopSpeaking 结算，这里不重复上报。
                }
            });
        } catch (Exception ignored) {}
        ttsReady = true;
        selectVoice(pendingText != null ? pendingGender : selectedGender);
        if (pendingText != null) {
            String text = pendingText;
            String utteranceId = pendingUtteranceId;
            float rate = pendingRate;
            float pitch = pendingPitch;
            float volume = pendingVolume;
            pendingText = null;
            speakInternal(text, utteranceId, rate, pitch, volume);
        }
    }

    private void emitSpeech(String event, String utteranceId) {
        JSObject data = new JSObject();
        data.put("utteranceId", utteranceId);
        // TTS 回调在系统 binder 线程触发；经桥的任务线程派发，与 addListener/removeListener 串行，避免并发修改监听器列表。
        Runnable notify = () -> notifyListeners(event, data);
        if (bridge != null) {
            try {
                bridge.execute(notify);
                return;
            } catch (Exception ignored) {}
        }
        notify.run();
    }

    private void flushPendingError() {
        if (pendingText == null) return;
        String utteranceId = pendingUtteranceId;
        pendingText = null;
        pendingUtteranceId = null;
        emitSpeech("speakError", utteranceId);
    }

    private boolean applyChineseLanguage() {
        if (tts == null) return false;
        try {
            int result = tts.setLanguage(Locale.SIMPLIFIED_CHINESE);
            if (result == TextToSpeech.LANG_MISSING_DATA || result == TextToSpeech.LANG_NOT_SUPPORTED) {
                result = tts.setLanguage(Locale.CHINESE);
            }
            if (result == TextToSpeech.LANG_MISSING_DATA || result == TextToSpeech.LANG_NOT_SUPPORTED) {
                result = tts.setLanguage(Locale.CHINA);
            }
            return result >= TextToSpeech.LANG_AVAILABLE;
        } catch (Exception ignored) {
            return false;
        }
    }

    @PluginMethod
    public void speak(PluginCall call) {
        String text = call.getString("text", "");
        if (text == null || text.trim().isEmpty()) {
            call.reject("朗读内容为空", "EMPTY_TEXT");
            return;
        }
        String utteranceId = call.getString("utteranceId", "utt-" + System.currentTimeMillis());
        float rate = clamp(call.getFloat("rate", 1f), 0.5f, 2f);
        float pitch = clamp(call.getFloat("pitch", 1f), 0.5f, 2f);
        float volume = clamp(call.getFloat("volume", 1f), 0f, 1f);
        String gender = "male".equals(call.getString("gender", "female")) ? "male" : "female";
        call.resolve();
        if (mainHandler == null) mainHandler = new Handler(Looper.getMainLooper());
        mainHandler.post(() -> {
            if (ttsReady && tts != null) {
                if (!gender.equals(selectedGender)) selectVoice(gender);
                speakInternal(text, utteranceId, rate, pitch, volume);
            } else {
                pendingText = text;
                pendingUtteranceId = utteranceId;
                pendingRate = rate;
                pendingPitch = pitch;
                pendingVolume = volume;
                pendingGender = gender;
                if (ttsFailed) {
                    // 上次初始化失败：再尝试一次，仍失败会通过 flushPendingError 通知前端。
                    ttsFailed = false;
                    ttsInitAttempts = 0;
                    initTts();
                }
            }
        });
    }

    // 按性别从系统中文音色中挑选：优先本地离线音色（网络音色在无网或受限时不会出声），
    // 名字带性别标识的高质量音色优先，否则用默认音色配合音高区分。
    private void selectVoice(String gender) {
        selectedGender = "male".equals(gender) ? "male" : "female";
        try {
            if (tts == null) return;
            Set<Voice> voices = tts.getVoices();
            if (voices == null || voices.isEmpty()) return;
            List<Voice> zh = new ArrayList<>();
            List<Voice> zhOffline = new ArrayList<>();
            for (Voice v : voices) {
                Locale loc = v.getLocale();
                if (loc == null || !loc.getLanguage().equalsIgnoreCase("zh")) continue;
                zh.add(v);
                if (!v.isNetworkConnectionRequired()) zhOffline.add(v);
            }
            List<Voice> pool = zhOffline.isEmpty() ? zh : zhOffline;
            if (pool.isEmpty()) return;
            boolean wantMale = "male".equals(selectedGender);
            java.util.regex.Pattern maleRe = java.util.regex.Pattern.compile("(kangkang|yunxi|yunyang|yunjian|yunfeng|yunye|yunhao|yunze|male|男|康康|云希|云扬|云健|云枫|云野)", java.util.regex.Pattern.CASE_INSENSITIVE);
            java.util.regex.Pattern femaleRe = java.util.regex.Pattern.compile("(huihui|xiaoxiao|xiaoyi|yaoyao|yunxia|xiaohan|xiaomeng|xiaomo|xiaoqiu|xiaorui|xiaoshuang|xiaoxuan|xiaoyan|xiaoyou|xiaozhen|tingting|meijia|female|女|晓晓|晓伊|慧慧|瑶瑶|婷婷)", java.util.regex.Pattern.CASE_INSENSITIVE);
            Voice best = null;
            int bestScore = Integer.MIN_VALUE;
            for (Voice v : pool) {
                String name = (v.getName() == null ? "" : v.getName()) + " " + (v.getFeatures() == null ? "" : v.getFeatures().toString());
                boolean female = femaleRe.matcher(name).find();
                boolean male = maleRe.matcher(name).find();
                int score = 0;
                if (wantMale) { if (male && !female) score += 10; else if (female && !male) score -= 10; }
                else { if (female && !male) score += 10; else if (male && !female) score -= 10; }
                if (v.getQuality() >= Voice.QUALITY_HIGH) score += 3;
                if ("CN".equalsIgnoreCase(v.getLocale().getCountry())) score += 2;
                if (score > bestScore) { bestScore = score; best = v; }
            }
            if (best != null) {
                int result = tts.setVoice(best);
                if (result == TextToSpeech.ERROR) applyChineseLanguage();
            }
        } catch (Exception ignored) { /* 选不到音色时继续使用默认音色 */ }
    }

    private void speakInternal(String text, String utteranceId, float rate, float pitch, float volume) {
        try {
            tts.setSpeechRate(rate);
            tts.setPitch(pitch);
            Bundle params = new Bundle();
            params.putFloat(TextToSpeech.Engine.KEY_PARAM_VOLUME, volume);
            int result = tts.speak(text, TextToSpeech.QUEUE_FLUSH, params, utteranceId);
            if (result == TextToSpeech.ERROR) {
                applyChineseLanguage();
                result = tts.speak(text, TextToSpeech.QUEUE_FLUSH, params, utteranceId);
            }
            if (result == TextToSpeech.ERROR) emitSpeech("speakError", utteranceId);
        } catch (Exception error) {
            emitSpeech("speakError", utteranceId);
        }
    }

    @PluginMethod
    public void stopSpeaking(PluginCall call) {
        Runnable stop = () -> {
            pendingText = null;
            try {
                if (tts != null) tts.stop();
            } catch (Exception ignored) {}
            call.resolve();
        };
        if (mainHandler == null) mainHandler = new Handler(Looper.getMainLooper());
        mainHandler.post(stop);
    }

    @PluginMethod
    public void startListening(PluginCall call) {
        if (getPermissionState("microphone") != PermissionState.GRANTED) {
            requestPermissionForAlias("microphone", call, "onMicPermission");
            return;
        }
        startListeningInternal(call);
    }

    @PermissionCallback
    private void onMicPermission(PluginCall call) {
        if (getPermissionState("microphone") == PermissionState.GRANTED) {
            startListeningInternal(call);
        } else {
            call.reject("麦克风权限被拒绝", "not-allowed");
        }
    }

    private void startListeningInternal(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            try {
                if (!SpeechRecognizer.isRecognitionAvailable(getContext())) {
                    call.reject("当前设备不支持语音识别", "unsupported");
                    return;
                }
                cleanupRecognizer();
                recognizer = SpeechRecognizer.createSpeechRecognizer(getContext());
                recognizer.setRecognitionListener(this);
                recognitionActive = true;
                sessionEnded = false;
                Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
                intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
                intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, "zh-CN");
                intent.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
                intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
                recognizer.startListening(intent);
                call.resolve();
            } catch (Exception error) {
                call.reject("无法启动语音识别", "audio-capture");
            }
        });
    }

    @PluginMethod
    public void stopListening(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            try {
                if (recognizer != null && recognitionActive) recognizer.stopListening();
            } catch (Exception ignored) {}
            call.resolve();
        });
    }

    @PluginMethod
    public void cancelListening(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            cleanupRecognizer();
            call.resolve();
        });
    }

    private void cleanupRecognizer() {
        recognitionActive = false;
        if (recognizer != null) {
            try {
                recognizer.cancel();
            } catch (Exception ignored) {}
            try {
                recognizer.destroy();
            } catch (Exception ignored) {}
            recognizer = null;
        }
    }

    private void emitEvent(String name, String key, String value) {
        JSObject data = new JSObject();
        if (key != null && value != null) data.put(key, value);
        notifyListeners(name, data);
    }

    private void finishSession(String errorCode) {
        if (sessionEnded) return;
        sessionEnded = true;
        recognitionActive = false;
        if (errorCode != null) emitEvent("error", "code", errorCode);
        emitEvent("end", null, null);
        if (recognizer != null) {
            try {
                recognizer.destroy();
            } catch (Exception ignored) {}
            recognizer = null;
        }
    }

    @Override
    public void onReadyForSpeech(Bundle params) {
        if (!sessionEnded) emitEvent("listening", null, null);
    }

    @Override
    public void onBeginningOfSpeech() {
        if (!sessionEnded) emitEvent("speech", null, null);
    }

    @Override
    public void onRmsChanged(float rmsdB) {}

    @Override
    public void onBufferReceived(byte[] buffer) {}

    @Override
    public void onEndOfSpeech() {}

    @Override
    public void onError(int error) {
        String code;
        switch (error) {
            case SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS:
                code = "not-allowed";
                break;
            case SpeechRecognizer.ERROR_NO_MATCH:
            case SpeechRecognizer.ERROR_SPEECH_TIMEOUT:
                code = "no-speech";
                break;
            case SpeechRecognizer.ERROR_AUDIO:
                code = "audio-capture";
                break;
            case SpeechRecognizer.ERROR_NETWORK:
            case SpeechRecognizer.ERROR_NETWORK_TIMEOUT:
            case SpeechRecognizer.ERROR_SERVER:
                code = "network";
                break;
            default:
                code = "unknown";
        }
        finishSession(code);
    }

    @Override
    public void onResults(Bundle results) {
        if (sessionEnded) return;
        ArrayList<String> matches = results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
        String text = matches != null && !matches.isEmpty() ? matches.get(0) : "";
        emitEvent("finalResult", "text", text);
        finishSession(null);
    }

    @Override
    public void onPartialResults(Bundle partialResults) {
        if (sessionEnded) return;
        ArrayList<String> matches = partialResults.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
        String text = matches != null && !matches.isEmpty() ? matches.get(0) : "";
        if (!text.isEmpty()) emitEvent("partialResult", "text", text);
    }

    @Override
    public void onEvent(int eventType, Bundle params) {}

    private static float clamp(float value, float min, float max) {
        return Math.max(min, Math.min(max, value));
    }

    @Override
    protected void handleOnDestroy() {
        cleanupRecognizer();
        pendingText = null;
        ttsGeneration++;
        if (tts != null) {
            try {
                tts.stop();
                tts.shutdown();
            } catch (Exception ignored) {}
            tts = null;
        }
        ttsReady = false;
        super.handleOnDestroy();
    }
}

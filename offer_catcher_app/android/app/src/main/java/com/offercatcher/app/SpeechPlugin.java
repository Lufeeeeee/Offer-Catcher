package com.offercatcher.app;

import android.Manifest;
import android.content.Intent;
import android.os.Bundle;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.util.ArrayList;
import java.util.Locale;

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
    private boolean ttsReady = false;
    private String pendingText = null;
    private String pendingUtteranceId = null;
    private float pendingRate = 1f;
    private float pendingPitch = 1f;
    private float pendingVolume = 1f;
    private boolean recognitionActive = false;
    private boolean sessionEnded = false;

    @Override
    public void load() {
        getActivity().runOnUiThread(() -> {
            try {
                tts = new TextToSpeech(getContext(), status -> {
                    if (status == TextToSpeech.SUCCESS && tts != null) {
                        tts.setLanguage(Locale.SIMPLIFIED_CHINESE);
                        tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                            @Override
                            public void onStart(String utteranceId) {
                                JSObject data = new JSObject();
                                data.put("utteranceId", utteranceId);
                                notifyListeners("speakStart", data);
                            }

                            @Override
                            public void onDone(String utteranceId) {
                                JSObject data = new JSObject();
                                data.put("utteranceId", utteranceId);
                                notifyListeners("speakDone", data);
                            }

                            @Override
                            public void onError(String utteranceId) {
                                JSObject data = new JSObject();
                                data.put("utteranceId", utteranceId);
                                notifyListeners("speakError", data);
                            }
                        });
                        ttsReady = true;
                        if (pendingText != null) {
                            speakInternal(pendingText, pendingUtteranceId, pendingRate, pendingPitch, pendingVolume);
                            pendingText = null;
                        }
                    }
                });
            } catch (Exception ignored) {
                ttsReady = false;
            }
        });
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
        call.resolve();
        getActivity().runOnUiThread(() -> {
            if (ttsReady && tts != null) {
                speakInternal(text, utteranceId, rate, pitch, volume);
            } else {
                pendingText = text;
                pendingUtteranceId = utteranceId;
                pendingRate = rate;
                pendingPitch = pitch;
                pendingVolume = volume;
            }
        });
    }

    private void speakInternal(String text, String utteranceId, float rate, float pitch, float volume) {
        try {
            tts.setSpeechRate(rate);
            tts.setPitch(pitch);
            Bundle params = new Bundle();
            params.putFloat(TextToSpeech.Engine.KEY_PARAM_VOLUME, volume);
            tts.speak(text, TextToSpeech.QUEUE_FLUSH, params, utteranceId);
        } catch (Exception error) {
            JSObject data = new JSObject();
            data.put("utteranceId", utteranceId);
            notifyListeners("speakError", data);
        }
    }

    @PluginMethod
    public void stopSpeaking(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            pendingText = null;
            try {
                if (tts != null) tts.stop();
            } catch (Exception ignored) {}
            call.resolve();
        });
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
        if (tts != null) {
            try {
                tts.stop();
                tts.shutdown();
            } catch (Exception ignored) {}
            tts = null;
        }
        super.handleOnDestroy();
    }
}

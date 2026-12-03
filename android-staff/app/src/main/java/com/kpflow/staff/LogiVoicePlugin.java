package com.kpflow.staff;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.media.AudioManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.provider.Settings;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.view.WindowManager;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

/**
 * 🎙 2026-12-03 AI비서 로지 ↔ 휴대폰 (웹 화면 src/logiNative.js 가 부른다)
 *  앱 안 웹 화면(WebView)은 웹 음성 인식 · 말하기를 못 써서 휴대폰 기능으로 대신한다.
 *  - startListening() / stopListening() : 말 받아 적기(휴대폰 음성 인식) → 이벤트 speechPartial · speechFinal · speechEnd
 *  - speak({ text }) / stopSpeaking()   : 소리로 읽기(휴대폰 TTS)
 *  - setWake({ on }) · pauseWake() · resumeWake() : "로지야" 기다리기(LogiWakeService) → 이벤트 wake
 *  - keepAwake({ on })                  : 로지가 듣는 · 말하는 동안 화면 안 꺼지게(2026-12-04)
 *  - info() · requestMic() · openOverlaySettings() · openBatterySettings()
 */
@CapacitorPlugin(
        name = "LogiVoice",
        permissions = {
                @Permission(alias = "microphone", strings = { Manifest.permission.RECORD_AUDIO }),
                @Permission(alias = "notifications", strings = { "android.permission.POST_NOTIFICATIONS" })
        }
)
public class LogiVoicePlugin extends Plugin {
    private static LogiVoicePlugin instance;
    private final Handler main = new Handler(Looper.getMainLooper());
    private SpeechRecognizer rec;
    private TextToSpeech tts;
    private boolean ttsReady = false;
    private final Map<String, PluginCall> speaking = new HashMap<>();
    private int seq = 0;

    /** 서비스가 "로지야"를 들었을 때 — 웹 화면이 살아 있으면 알리고 true */
    public static boolean fireWake() {
        LogiVoicePlugin p = instance;
        if (p == null) return false;
        p.notifyListeners("wake", new JSObject(), true);
        return true;
    }

    @Override
    public void load() {
        instance = this;
        tts = new TextToSpeech(getContext(), (status) -> {
            ttsReady = status == TextToSpeech.SUCCESS;
            if (ttsReady) {
                tts.setLanguage(Locale.KOREAN);
                tts.setSpeechRate(1.05f);
                tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                    @Override public void onStart(String id) { }
                    @Override public void onDone(String id) { done(id); }
                    @Override public void onError(String id) { done(id); }
                    @Override public void onStop(String id, boolean interrupted) { done(id); }
                });
            }
        });
        Intent i = getActivity() != null ? getActivity().getIntent() : null;
        if (i != null && i.getBooleanExtra(LogiWakeService.EXTRA_WAKE, false)) {
            i.removeExtra(LogiWakeService.EXTRA_WAKE);
            notifyListeners("wake", new JSObject(), true);
        }
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        if (intent != null && intent.getBooleanExtra(LogiWakeService.EXTRA_WAKE, false)) {
            intent.removeExtra(LogiWakeService.EXTRA_WAKE);
            notifyListeners("wake", new JSObject(), true);
        }
    }

    @Override protected void handleOnResume() { super.handleOnResume(); LogiWakeService.appVisible = true; }
    @Override protected void handleOnPause() { super.handleOnPause(); LogiWakeService.appVisible = false; }

    @Override
    protected void handleOnDestroy() {
        main.post(() -> { if (rec != null) { try { rec.destroy(); } catch (Exception ignored) { } rec = null; } });
        if (tts != null) { try { tts.shutdown(); } catch (Exception ignored) { } }
        if (instance == this) instance = null;
        super.handleOnDestroy();
    }

    private boolean micOk() { return getPermissionState("microphone") == PermissionState.GRANTED; }

    @PluginMethod
    public void info(PluginCall call) {
        Context c = getContext();
        JSObject o = new JSObject();
        o.put("native", true);
        o.put("recognizer", SpeechRecognizer.isRecognitionAvailable(c));
        o.put("tts", ttsReady);
        o.put("mic", micOk());
        o.put("overlay", Build.VERSION.SDK_INT < 23 || Settings.canDrawOverlays(c));
        o.put("wakeRunning", LogiWakeService.running);
        boolean battery = true;
        try { PowerManager pm = (PowerManager) c.getSystemService(Context.POWER_SERVICE); if (pm != null && Build.VERSION.SDK_INT >= 23) battery = pm.isIgnoringBatteryOptimizations(c.getPackageName()); } catch (Exception ignored) { }
        o.put("battery", battery);
        call.resolve(o);
    }

    @PluginMethod
    public void requestMic(PluginCall call) {
        if (micOk()) { JSObject o = new JSObject(); o.put("mic", true); call.resolve(o); return; }
        requestPermissionForAlias("microphone", call, "micResult");
    }

    @PermissionCallback
    private void micResult(PluginCall call) {
        JSObject o = new JSObject();
        o.put("mic", micOk());
        call.resolve(o);
    }

    // ── "로지야" 기다리기 ──
    @PluginMethod
    public void setWake(PluginCall call) {
        boolean on = Boolean.TRUE.equals(call.getBoolean("on", false));
        Context c = getContext();
        if (!on) {
            c.stopService(new Intent(c, LogiWakeService.class));
            call.resolve();
            return;
        }
        if (!micOk()) { requestPermissionForAlias("microphone", call, "wakeMicResult"); return; }
        startWake(call);
    }

    @PermissionCallback
    private void wakeMicResult(PluginCall call) {
        if (!micOk()) { call.reject("마이크 권한이 없어요", "not-allowed"); return; }
        startWake(call);
    }

    private void startWake(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 33 && getPermissionState("notifications") != PermissionState.GRANTED) {
            requestPermissionForAlias("notifications", call, "wakeNotiResult"); // 거절해도 동작은 한다(알림만 안 보임)
            return;
        }
        try { LogiWakeService.start(getContext()); call.resolve(); }
        catch (Exception e) { call.reject("호출 대기를 켜지 못했어요: " + e.getMessage()); }
    }

    @PermissionCallback
    private void wakeNotiResult(PluginCall call) {
        try { LogiWakeService.start(getContext()); call.resolve(); }
        catch (Exception e) { call.reject("호출 대기를 켜지 못했어요: " + e.getMessage()); }
    }

    @PluginMethod public void pauseWake(PluginCall call) { LogiWakeService.send(getContext(), LogiWakeService.ACTION_PAUSE); call.resolve(); }
    @PluginMethod public void resumeWake(PluginCall call) { LogiWakeService.send(getContext(), LogiWakeService.ACTION_RESUME); call.resolve(); }

    @PluginMethod
    public void openOverlaySettings(PluginCall call) {
        try {
            Intent i = new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:" + getContext().getPackageName()));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(i);
        } catch (Exception ignored) { }
        call.resolve();
    }

    @PluginMethod
    public void openBatterySettings(PluginCall call) {
        try {
            Intent i = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + getContext().getPackageName()));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(i);
        } catch (Exception ignored) { }
        call.resolve();
    }

    // ── 화면 켜 두기 ──
    @PluginMethod
    public void keepAwake(PluginCall call) {
        boolean on = Boolean.TRUE.equals(call.getBoolean("on", false));
        if (getActivity() == null) { call.resolve(); return; }
        getActivity().runOnUiThread(() -> {
            try {
                if (on) getActivity().getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                else getActivity().getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            } catch (Exception ignored) { }
            call.resolve();
        });
    }

    // ── 말 받아 적기(앱이 앞에 있을 때) ──
    @PluginMethod
    public void startListening(PluginCall call) {
        if (!micOk()) { requestPermissionForAlias("microphone", call, "listenMicResult"); return; }
        listen(call);
    }

    @PermissionCallback
    private void listenMicResult(PluginCall call) {
        if (!micOk()) { call.reject("마이크 권한이 없어요", "not-allowed"); return; }
        listen(call);
    }

    private void listen(PluginCall call) {
        main.post(() -> {
            try {
                if (rec == null) {
                    rec = SpeechRecognizer.createSpeechRecognizer(getContext());
                    rec.setRecognitionListener(listener);
                } else {
                    rec.cancel();
                }
                Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
                i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
                i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, "ko-KR");
                i.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
                i.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3);
                // 잠깐 멈춰도 바로 끊지 않게(기기가 따르면) — 끊겨도 웹 화면이 다시 이어 듣는다
                i.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 6000);
                i.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, 5000);
                i.putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, getContext().getPackageName());
                muteBeep();
                rec.startListening(i);
                call.resolve();
            } catch (Exception e) {
                call.reject("음성 인식을 시작하지 못했어요: " + e.getMessage());
            }
        });
    }

    // 다시 들을 때마다 나는 "띵" 소리를 잠깐 줄인다(0.8초)
    private void muteBeep() {
        try {
            AudioManager am = (AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
            if (am == null || Build.VERSION.SDK_INT < 23 || (tts != null && tts.isSpeaking())) return;
            am.adjustStreamVolume(AudioManager.STREAM_MUSIC, AudioManager.ADJUST_MUTE, 0);
            main.postDelayed(() -> { try { am.adjustStreamVolume(AudioManager.STREAM_MUSIC, AudioManager.ADJUST_UNMUTE, 0); } catch (Exception ignored) { } }, 800);
        } catch (Exception ignored) { }
    }

    @PluginMethod
    public void stopListening(PluginCall call) {
        main.post(() -> { if (rec != null) { try { rec.cancel(); } catch (Exception ignored) { } } });
        call.resolve();
    }

    private final RecognitionListener listener = new RecognitionListener() {
        @Override public void onReadyForSpeech(Bundle params) { }
        @Override public void onBeginningOfSpeech() { }
        @Override public void onRmsChanged(float rmsdB) { }
        @Override public void onBufferReceived(byte[] buffer) { }
        @Override public void onEndOfSpeech() { }
        @Override public void onEvent(int eventType, Bundle params) { }

        @Override
        public void onPartialResults(Bundle b) {
            ArrayList<String> l = b != null ? b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION) : null;
            if (l == null || l.isEmpty()) return;
            JSObject o = new JSObject();
            o.put("text", l.get(0));
            notifyListeners("speechPartial", o);
        }

        @Override
        public void onResults(Bundle b) {
            ArrayList<String> l = b != null ? b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION) : null;
            JSObject o = new JSObject();
            JSArray arr = new JSArray();
            if (l != null) for (String s : l) arr.put(s);
            o.put("texts", arr);
            notifyListeners("speechFinal", o);
            notifyListeners("speechEnd", new JSObject());
        }

        @Override
        public void onError(int error) {
            JSObject o = new JSObject();
            String code = error == SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS ? "not-allowed"
                    : error == SpeechRecognizer.ERROR_NO_MATCH || error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT ? "no-speech"
                    : error == SpeechRecognizer.ERROR_NETWORK || error == SpeechRecognizer.ERROR_NETWORK_TIMEOUT ? "network"
                    : "error-" + error;
            o.put("error", code);
            notifyListeners("speechEnd", o);
        }
    };

    // ── 소리로 읽기 ──
    @PluginMethod
    public void speak(PluginCall call) {
        String text = call.getString("text", "");
        if (!ttsReady || text == null || text.isEmpty()) { JSObject o = new JSObject(); o.put("spoken", false); call.resolve(o); return; }
        String id = "logi" + (++seq);
        synchronized (speaking) { speaking.put(id, call); }
        Bundle params = new Bundle();
        params.putInt(TextToSpeech.Engine.KEY_PARAM_STREAM, AudioManager.STREAM_MUSIC);
        if (tts.speak(text, TextToSpeech.QUEUE_FLUSH, params, id) != TextToSpeech.SUCCESS) done(id);
    }

    @PluginMethod
    public void stopSpeaking(PluginCall call) {
        if (tts != null) { try { tts.stop(); } catch (Exception ignored) { } }
        synchronized (speaking) { for (PluginCall c : speaking.values()) { JSObject o = new JSObject(); o.put("spoken", false); c.resolve(o); } speaking.clear(); }
        call.resolve();
    }

    private void done(String id) {
        PluginCall c;
        synchronized (speaking) { c = speaking.remove(id); }
        if (c != null) { JSObject o = new JSObject(); o.put("spoken", true); c.resolve(o); }
    }
}

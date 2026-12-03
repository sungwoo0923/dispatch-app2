package com.kpflow.staff;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.provider.Settings;
import android.util.Log;

import androidx.core.app.NotificationCompat;

import org.json.JSONObject;
import org.vosk.LibVosk;
import org.vosk.LogLevel;
import org.vosk.Model;
import org.vosk.Recognizer;
import org.vosk.android.RecognitionListener;
import org.vosk.android.SpeechService;
import org.vosk.android.StorageService;

import java.util.regex.Pattern;

/**
 * 🎙 2026-12-03 "로지야" 기다리기 — 화면이 꺼져 있거나 다른 앱을 쓰는 중에도.
 *  · 알림창에 "로지가 듣고 있어요"를 띄운 채(마이크 포그라운드 서비스) 휴대폰 안에서 소리를 글자로 바꿔(Vosk · 인터넷 안 씀) "로지야"만 찾는다.
 *    들은 소리는 어디에도 보내거나 저장하지 않는다.
 *  · 찾으면 → 진동 → 앱을 앞으로 띄운다(화면 켜기 · 잠금 해제 요청). 앱이 이미 앞에 있으면 웹 화면에 바로 알린다.
 *    다른 앱 위에 표시 권한이 없으면 "로지를 불렀어요" 전체 화면 알림으로 띄운다.
 *  · 앱이 말을 받아 적는 동안(PAUSE)은 마이크를 놓아 주고, 끝나면(RESUME) 다시 기다린다.
 */
public class LogiWakeService extends Service implements RecognitionListener {
    public static final String EXTRA_WAKE = "logiWake";
    public static final String ACTION_PAUSE = "com.kpflow.staff.LOGI_PAUSE";
    public static final String ACTION_RESUME = "com.kpflow.staff.LOGI_RESUME";
    private static final String TAG = "LogiWake";
    private static final String CH_LISTEN = "logi_listen";
    private static final String CH_WAKE = "logi_wake";
    private static final int ID_LISTEN = 7101;
    private static final int ID_WAKE = 7102;
    // "로지야" · 잘못 알아듣는 모양(노지야 · 로찌야 · 로지아 …) — 띄어쓰기는 빼고 본다
    private static final Pattern WAKE = Pattern.compile("(로|노|도|러)(지|찌|쥐|즈)(야|아|여|이야)");
    private static final Pattern NOT_WAKE = Pattern.compile("(로지스|로지텍|노지재배|도지사)");

    public static volatile boolean running = false;
    public static volatile boolean appVisible = false; // LogiVoicePlugin 이 앱 화면이 앞에 있는지 알려 준다

    private Model model;
    private SpeechService speech;
    private boolean paused = false;
    private long lastWake = 0;

    public static void start(Context ctx) {
        if (running) return; // 이미 켜져 있음(앱이 받아 적는 중일 수도 있어 그대로 둔다)
        Intent i = new Intent(ctx, LogiWakeService.class);
        if (Build.VERSION.SDK_INT >= 26) ctx.startForegroundService(i); else ctx.startService(i);
    }

    public static void send(Context ctx, String action) {
        if (!running) return;
        Intent i = new Intent(ctx, LogiWakeService.class).setAction(action);
        try { ctx.startService(i); } catch (Exception e) { Log.w(TAG, "send " + action, e); }
    }

    @Override
    public void onCreate() {
        super.onCreate();
        channels();
        try {
            Notification n = listenNotification();
            if (Build.VERSION.SDK_INT >= 30) startForeground(ID_LISTEN, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE);
            else startForeground(ID_LISTEN, n);
        } catch (Exception e) {
            // 안드로이드 14: 앱이 뒤에 있을 때는 마이크 서비스를 새로 켤 수 없다 → 다음에 앱을 열면 다시 켠다
            Log.w(TAG, "startForeground 실패", e);
            stopSelf();
            return;
        }
        running = true;
        LibVosk.setLogLevel(LogLevel.WARNINGS);
        StorageService.unpack(this, "model-ko", "model",
                (m) -> { model = m; listen(); },
                (e) -> { Log.e(TAG, "모델을 열지 못함", e); stopSelf(); });
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String a = intent != null ? intent.getAction() : null;
        if (ACTION_PAUSE.equals(a)) { paused = true; quiet(); }
        else if (ACTION_RESUME.equals(a)) { paused = false; listen(); }
        return START_STICKY;
    }

    private void listen() {
        if (model == null || paused || speech != null) return;
        try {
            Recognizer rec = new Recognizer(model, 16000.0f);
            speech = new SpeechService(rec, 16000.0f);
            speech.startListening(this);
        } catch (Exception e) {
            Log.e(TAG, "마이크를 열지 못함", e);
            speech = null;
        }
    }

    private void quiet() {
        SpeechService s = speech;
        speech = null;
        if (s != null) { try { s.stop(); s.shutdown(); } catch (Exception ignored) { } }
    }

    private void check(String json, String key) {
        String text;
        try { text = new JSONObject(json).optString(key, ""); } catch (Exception e) { return; }
        String t = text.replace(" ", "");
        if (t.isEmpty() || NOT_WAKE.matcher(t).find()) return;
        boolean hit = WAKE.matcher(t).find() || ("text".equals(key) && (t.equals("로지") || t.equals("노지")));
        if (!hit) return;
        long now = System.currentTimeMillis();
        if (now - lastWake < 4000) return;
        lastWake = now;
        wake();
    }

    private void wake() {
        paused = true; // 앱이 말을 받아 적는 동안 마이크를 쓰도록 놓아 준다(끝나면 앱이 RESUME)
        quiet();
        try {
            Vibrator v = (Vibrator) getSystemService(VIBRATOR_SERVICE);
            if (v != null) { if (Build.VERSION.SDK_INT >= 26) v.vibrate(VibrationEffect.createOneShot(60, 200)); else v.vibrate(60); }
        } catch (Exception ignored) { }
        if (appVisible && LogiVoicePlugin.fireWake()) return; // 이미 앱이 앞에 있음
        Intent open = new Intent(this, MainActivity.class)
                .putExtra(EXTRA_WAKE, true)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT);
        boolean canOverlay = Build.VERSION.SDK_INT < 23 || Settings.canDrawOverlays(this);
        if (canOverlay) {
            try { startActivity(open); return; } catch (Exception e) { Log.w(TAG, "앱 열기 실패 → 알림", e); }
        }
        PendingIntent pi = PendingIntent.getActivity(this, 1, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification n = new NotificationCompat.Builder(this, CH_WAKE)
                .setSmallIcon(R.mipmap.ic_launcher)
                .setContentTitle("로지를 불렀어요")
                .setContentText("눌러서 말씀해 주세요")
                .setPriority(NotificationCompat.PRIORITY_MAX)
                .setCategory(NotificationCompat.CATEGORY_CALL)
                .setAutoCancel(true)
                .setTimeoutAfter(30000)
                .setContentIntent(pi)
                .setFullScreenIntent(pi, true)
                .build();
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (nm != null) nm.notify(ID_WAKE, n);
        // 30초 안에 앱을 안 열면 다시 기다린다
        new android.os.Handler(getMainLooper()).postDelayed(() -> { if (paused && !appVisible) { paused = false; listen(); } }, 30000);
    }

    private void channels() {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (nm == null) return;
        NotificationChannel a = new NotificationChannel(CH_LISTEN, "로지 호출 대기", NotificationManager.IMPORTANCE_LOW);
        a.setDescription("\"로지야\"를 기다리는 동안 떠 있어요");
        a.setShowBadge(false);
        nm.createNotificationChannel(a);
        NotificationChannel b = new NotificationChannel(CH_WAKE, "로지 호출", NotificationManager.IMPORTANCE_HIGH);
        b.setDescription("\"로지야\"라고 부르면 앱을 띄워요");
        nm.createNotificationChannel(b);
    }

    private Notification listenNotification() {
        Intent open = new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pi = PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        return new NotificationCompat.Builder(this, CH_LISTEN)
                .setSmallIcon(R.mipmap.ic_launcher)
                .setContentTitle("로지가 듣고 있어요")
                .setContentText("\"로지야\" 하고 부르세요 · 끄려면 AI비서 로지 창에서 호출을 꺼요")
                .setOngoing(true)
                .setPriority(NotificationCompat.PRIORITY_LOW)
                .setContentIntent(pi)
                .build();
    }

    // ── Vosk 듣기 결과 ──
    @Override public void onPartialResult(String hypothesis) { check(hypothesis, "partial"); }
    @Override public void onResult(String hypothesis) { check(hypothesis, "text"); }
    @Override public void onFinalResult(String hypothesis) { check(hypothesis, "text"); }
    @Override public void onError(Exception e) { Log.w(TAG, "듣기 오류", e); quiet(); if (!paused) listen(); }
    @Override public void onTimeout() { quiet(); if (!paused) listen(); }

    @Override
    public void onDestroy() {
        running = false;
        quiet();
        if (model != null) { try { model.close(); } catch (Exception ignored) { } model = null; }
        super.onDestroy();
    }

    @Override public IBinder onBind(Intent intent) { return null; }
}

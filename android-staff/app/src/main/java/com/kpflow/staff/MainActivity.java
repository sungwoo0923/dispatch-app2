package com.kpflow.staff;

import android.app.KeyguardManager;
import android.content.Intent;
import android.os.Build;
import android.os.Bundle;
import android.view.WindowManager;

import com.getcapacitor.BridgeActivity;

/**
 * LogisWeb 로지(직원용 앱) — 웹 화면(/app)을 그대로 연다.
 * 🎙 2026-12-03 "로지야"(LogiWakeService)로 깨우면 화면을 켜고 잠금 화면 위로 올라와 잠금 해제를 부탁한다
 *   (회사 정보가 잠금 화면에 그냥 보이지 않게 — 잠금 해제 뒤에 듣기 화면이 뜬다).
 */
public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(LogiVoicePlugin.class);
        super.onCreate(savedInstanceState);
        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().getSettings().setTextZoom(100); // 휴대폰 글자 크기와 상관없이 웹과 같은 크기
        }
        wakeUp(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        wakeUp(intent);
    }

    private void wakeUp(Intent intent) {
        if (intent == null || !intent.getBooleanExtra(LogiWakeService.EXTRA_WAKE, false)) return;
        try {
            if (Build.VERSION.SDK_INT >= 27) {
                setShowWhenLocked(true);
                setTurnScreenOn(true);
            } else {
                getWindow().addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);
            }
            KeyguardManager km = (KeyguardManager) getSystemService(KEYGUARD_SERVICE);
            if (km != null && km.isKeyguardLocked() && Build.VERSION.SDK_INT >= 26) km.requestDismissKeyguard(this, null);
        } catch (Exception ignored) { }
    }
}

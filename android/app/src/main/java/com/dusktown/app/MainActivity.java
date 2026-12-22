package com.dusktown.app;

import android.os.Bundle;
import android.webkit.WebSettings;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    private LowLatencyAudio nativeAudio;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        // The game unlocks audio on its own real touch/pointer gestures. Lifting
        // the WebView's extra autoplay gate lets the Web Audio context resume
        // as soon as the app returns to the foreground instead of waiting for
        // another tap (still used for the ambience/sprint-breath loops and as
        // the fallback when the native mixer is unavailable).
        WebSettings settings = getBridge().getWebView().getSettings();
        settings.setMediaPlaybackRequiresUserGesture(false);
        // Native low-latency mixer for the WAV sound effects; the web client
        // detects it as window.DuskTownAudio (see src/audio.js).
        nativeAudio = new LowLatencyAudio(this);
        getBridge().getWebView().addJavascriptInterface(nativeAudio, "DuskTownAudio");
    }

    @Override
    public void onPause() {
        super.onPause();
        if (nativeAudio != null) nativeAudio.setPaused(true);
    }

    @Override
    public void onResume() {
        super.onResume();
        if (nativeAudio != null) nativeAudio.setPaused(false);
    }
}

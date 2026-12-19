package com.horizonteminimal.pomodoro;

import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.view.Window;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private float lastSafeTopDp = 0f;
    private float lastSafeBottomDp = 0f;
    private float lastSafeLeftDp = 0f;
    private float lastSafeRightDp = 0f;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        AppCrashLogger.install(this);
        registerPlugin(TimerNotificationPlugin.class);
        registerPlugin(WaterHapticsPlugin.class);
        registerPlugin(DiagnosticsPlugin.class);
        super.onCreate(savedInstanceState);

        int initialBg = Color.parseColor("#06140E");
        Window window = getWindow();
        WindowCompat.setDecorFitsSystemWindows(window, false);
        window.getDecorView().setBackgroundColor(initialBg);

        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.VANILLA_ICE_CREAM) {
            applyLegacyTransparentBars(window);
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            window.setStatusBarContrastEnforced(false);
            window.setNavigationBarContrastEnforced(false);
        }

        WindowInsetsControllerCompat controller =
            WindowCompat.getInsetsController(window, window.getDecorView());
        controller.setAppearanceLightStatusBars(false);
        controller.setAppearanceLightNavigationBars(false);

        ViewCompat.setOnApplyWindowInsetsListener(window.getDecorView(), (view, windowInsets) -> {
            Insets insets = windowInsets.getInsets(
                WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
            );
            float density = getResources().getDisplayMetrics().density;
            if (density <= 0f) density = 1f;
            lastSafeTopDp = insets.top / density;
            lastSafeBottomDp = insets.bottom / density;
            lastSafeLeftDp = insets.left / density;
            lastSafeRightDp = insets.right / density;
            pushSafeAreaInsetsToWebView();
            return windowInsets;
        });
    }

    @Override
    public void onResume() {
        super.onResume();
        ViewCompat.requestApplyInsets(getWindow().getDecorView());
        pushSafeAreaInsetsToWebView();
    }

    private void pushSafeAreaInsetsToWebView() {
        if (getBridge() == null || getBridge().getWebView() == null) {
            return;
        }
        final String js = String.format(
            java.util.Locale.ROOT,
            "document.documentElement.style.setProperty('--safe-top','%.1fpx');"
                + "document.documentElement.style.setProperty('--safe-bottom','%.1fpx');"
                + "document.documentElement.style.setProperty('--safe-left','%.1fpx');"
                + "document.documentElement.style.setProperty('--safe-right','%.1fpx');",
            lastSafeTopDp,
            lastSafeBottomDp,
            lastSafeLeftDp,
            lastSafeRightDp
        );
        getBridge().getWebView().post(() -> {
            try {
                getBridge().getWebView().evaluateJavascript(js, null);
            } catch (Exception ignored) {
                // WebView aún no listo
            }
        });
    }

    @SuppressWarnings("deprecation")
    private void applyLegacyTransparentBars(Window window) {
        window.setStatusBarColor(Color.TRANSPARENT);
        window.setNavigationBarColor(Color.TRANSPARENT);
    }
}

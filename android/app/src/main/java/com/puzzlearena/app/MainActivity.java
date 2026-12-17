package com.puzzlearena.app;

import android.os.Bundle;
import android.os.SystemClock;
import android.view.View;
import android.webkit.WebView;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.splashscreen.SplashScreen;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;

public class MainActivity extends BridgeActivity {
  /** Longest the launch screen waits for the game page (no network: show whatever there is). */
  private static final long SPLASH_MAX_MS = 8000;
  private volatile boolean pageLoaded = false;

  @Override
  public void onCreate(Bundle savedInstanceState) {
    // The launch screen (icon on the loading screen's purple) stays until the game page has loaded,
    // then fades into the page's own boot screen: no blank WebView in between.
    SplashScreen splash = SplashScreen.installSplashScreen(this);
    final long start = SystemClock.uptimeMillis();
    splash.setKeepOnScreenCondition(() -> !pageLoaded && SystemClock.uptimeMillis() - start < SPLASH_MAX_MS);
    splash.setOnExitAnimationListener((view) -> view.getView().animate().alpha(0f).setDuration(350).withEndAction(view::remove).start());
    super.onCreate(savedInstanceState);
    bridge.addWebViewListener(new WebViewListener() {
      @Override
      public void onPageLoaded(WebView webView) {
        pageLoaded = true;
      }
    });
    hideSystemBars();
    // Full screen draws under the keyboard too: pad the content by the keyboard's height so the
    // WebView shrinks and the game can lift the box being typed in above the keys.
    View content = findViewById(android.R.id.content);
    ViewCompat.setOnApplyWindowInsetsListener(content, (v, insets) -> {
      int ime = insets.getInsets(WindowInsetsCompat.Type.ime()).bottom;
      v.setPadding(0, 0, 0, ime);
      return insets;
    });
  }

  @Override
  public void onWindowFocusChanged(boolean hasFocus) {
    super.onWindowFocusChanged(hasFocus);
    // Android shows the bars again after a dialog or the keyboard: hide them each time the game is back.
    if (hasFocus) hideSystemBars();
  }

  /** Full screen like a game: no status bar, no navigation bar; a swipe from the edge shows them for a moment. */
  private void hideSystemBars() {
    WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
    WindowInsetsControllerCompat c = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
    c.hide(WindowInsetsCompat.Type.systemBars());
    c.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
  }
}

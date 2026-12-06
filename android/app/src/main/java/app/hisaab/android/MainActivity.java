package app.hisaab.android;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.net.Uri;
import android.net.http.SslError;
import android.os.Build;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.CookieManager;
import android.webkit.SslErrorHandler;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;
import androidx.browser.customtabs.CustomTabsIntent;
import java.nio.charset.StandardCharsets;

public final class MainActivity extends Activity {
    private static final int BACKGROUND = Color.rgb(17, 17, 21);
    private final NavigationPolicy navigation = new NavigationPolicy(BuildConfig.APP_URL);
    private WebView webView;
    private ProgressBar progress;
    private LinearLayout errorView;
    private TextView errorMessage;
    private String retryUrl = BuildConfig.APP_URL;
    private boolean failed;
    private boolean finishingSignIn;

    @Override
    @SuppressLint("SetJavaScriptEnabled")
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(BACKGROUND);
        setContentView(root);
        // Android 15 enforces edge-to-edge. Keep the web UI clear of system bars
        // and the keyboard without depending on WebView's CSS safe-area support.
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            root.setOnApplyWindowInsetsListener((view, insets) -> {
                android.graphics.Insets bars = insets.getInsets(
                        WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout()
                                | WindowInsets.Type.ime());
                view.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                return WindowInsets.CONSUMED;
            });
        }

        FrameLayout content = new FrameLayout(this);
        root.addView(content, new LinearLayout.LayoutParams(-1, 0, 1));
        webView = new WebView(this);
        webView.setBackgroundColor(BACKGROUND);
        content.addView(webView, new FrameLayout.LayoutParams(-1, -1));

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setMediaPlaybackRequiresUserGesture(true);
        settings.setSafeBrowsingEnabled(true);
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(webView, false);
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);
        // No JavaScript/native bridge: loaded pages cannot call Android APIs.

        progress = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        progress.setContentDescription(getString(R.string.loading));
        content.addView(progress, new FrameLayout.LayoutParams(-1, dp(3), Gravity.TOP));
        createErrorView(content);

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onProgressChanged(WebView view, int value) {
                progress.setProgress(value);
                progress.setVisibility(value == 100 || failed ? View.GONE : View.VISIBLE);
            }
        });
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                if (!request.isForMainFrame()) return false;
                String url = request.getUrl().toString();
                if (navigation.isLogin(url) || navigation.isDiscord(url)) {
                    startBrowserSignIn();
                    return true;
                }
                if (navigation.isInternal(url)) return false;
                if (navigation.isExternal(url)) openExternal(url);
                return true;
            }

            @Override
            public void onPageStarted(WebView view, String url, android.graphics.Bitmap icon) {
                if (navigation.isLogin(url) || navigation.isDiscord(url)) {
                    view.stopLoading();
                    startBrowserSignIn();
                    return;
                }
                if (!navigation.isInternal(url)) {
                    view.stopLoading();
                    if (navigation.isExternal(url)) openExternal(url);
                    return;
                }
                retryUrl = url;
                failed = false;
                errorView.setVisibility(View.GONE);
                progress.setVisibility(View.VISIBLE);
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                CookieManager.getInstance().flush();
                if (navigation.isApp(url) && finishingSignIn && !failed) {
                    finishingSignIn = false;
                    view.clearHistory();
                }
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request,
                                        WebResourceError error) {
                if (request.isForMainFrame()) showLoadError();
            }

            @Override
            public void onReceivedHttpError(WebView view, WebResourceRequest request,
                                            WebResourceResponse response) {
                if (request.isForMainFrame() && response.getStatusCode() >= 400) {
                    showLoadError();
                }
            }

            @Override
            public void onReceivedSslError(WebView view, SslErrorHandler handler, SslError error) {
                handler.cancel();
                if (error.getUrl().equals(view.getUrl())) {
                    showError(R.string.secure_connection_message);
                }
            }
        });

        if (savedInstanceState == null || webView.restoreState(savedInstanceState) == null) {
            webView.loadUrl(BuildConfig.APP_URL);
        } else {
            String restoredUrl = webView.getUrl();
            if (!navigation.isInternal(restoredUrl)) {
                webView.loadUrl(BuildConfig.APP_URL);
            } else {
                retryUrl = restoredUrl;
                finishingSignIn = savedInstanceState.getBoolean("finishingSignIn");
            }
        }
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::handleBack);
        }
        handleAuthCallback(getIntent());
    }

    private SharedPreferences pendingSignIn() {
        return getSharedPreferences("pending_sign_in", MODE_PRIVATE);
    }

    private void startBrowserSignIn() {
        String verifier = MobileSignIn.newVerifier();
        // Commit before leaving the activity so the handoff survives process death.
        if (!pendingSignIn().edit().putString("verifier", verifier)
                .putLong("startedAt", System.currentTimeMillis()).commit()) {
            Toast.makeText(this, R.string.sign_in_failed, Toast.LENGTH_LONG).show();
            return;
        }
        Uri url = Uri.parse(BuildConfig.APP_URL + "api/auth/login").buildUpon()
                .appendQueryParameter("mobile", BuildConfig.DEBUG ? "android-preview" : "android")
                .appendQueryParameter("challenge", MobileSignIn.challenge(verifier)).build();
        try {
            new CustomTabsIntent.Builder().setShowTitle(true)
                    .setShareState(CustomTabsIntent.SHARE_STATE_OFF).build().launchUrl(this, url);
        } catch (ActivityNotFoundException e) {
            pendingSignIn().edit().clear().apply();
            Toast.makeText(this, R.string.browser_unavailable, Toast.LENGTH_LONG).show();
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleAuthCallback(intent);
    }

    private void handleAuthCallback(Intent intent) {
        if (!Intent.ACTION_VIEW.equals(intent.getAction()) || intent.getData() == null) return;
        Uri uri = intent.getData();
        intent.setData(null); // Do not redeem again after activity recreation.
        if (!MobileSignIn.isCallback(uri.toString(), BuildConfig.APPLICATION_ID)) return;
        SharedPreferences pending = pendingSignIn();
        String verifier = pending.getString("verifier", null);
        if (!MobileSignIn.pendingValid(verifier, pending.getLong("startedAt", 0), System.currentTimeMillis())) {
            pending.edit().clear().apply();
            Toast.makeText(this, R.string.sign_in_failed, Toast.LENGTH_LONG).show();
            return;
        }
        String code = uri.getQueryParameter("code");
        if (uri.getQueryParameter("error") != null || !MobileSignIn.validCode(code)
                || uri.getQueryParameters("code").size() != 1) {
            Toast.makeText(this, R.string.sign_in_failed, Toast.LENGTH_LONG).show();
            return;
        }
        pending.edit().clear().commit();
        finishingSignIn = true;
        // The proof stays on this device until POSTed over HTTPS. Only an opaque,
        // single-use code is carried by the browser's return intent.
        webView.postUrl(BuildConfig.APP_URL + "api/auth/mobile/exchange",
                ("code=" + code + "&verifier=" + verifier).getBytes(StandardCharsets.US_ASCII));
    }

    private void showLoadError() {
        if (finishingSignIn) {
            finishingSignIn = false;
            retryUrl = BuildConfig.APP_URL;
            showError(R.string.sign_in_failed);
        } else {
            showError(R.string.connection_message);
        }
    }

    private void createErrorView(FrameLayout content) {
        errorView = new LinearLayout(this);
        errorView.setOrientation(LinearLayout.VERTICAL);
        errorView.setGravity(Gravity.CENTER);
        errorView.setPadding(dp(32), dp(32), dp(32), dp(32));
        errorView.setBackgroundColor(BACKGROUND);
        errorView.setVisibility(View.GONE);
        TextView title = new TextView(this);
        title.setText(R.string.connection_title);
        title.setTextColor(Color.WHITE);
        title.setTextSize(24);
        title.setGravity(Gravity.CENTER);
        errorView.addView(title);
        errorMessage = new TextView(this);
        errorMessage.setTextColor(Color.rgb(154, 154, 168));
        errorMessage.setTextSize(16);
        errorMessage.setGravity(Gravity.CENTER);
        errorMessage.setPadding(0, dp(12), 0, dp(24));
        errorView.addView(errorMessage);
        Button retry = new Button(this);
        retry.setText(R.string.retry);
        retry.setOnClickListener(view -> webView.loadUrl(
                navigation.isInternal(retryUrl) ? retryUrl : BuildConfig.APP_URL));
        errorView.addView(retry);
        Button home = new Button(this);
        home.setText(R.string.home);
        home.setOnClickListener(view -> webView.loadUrl(BuildConfig.APP_URL));
        errorView.addView(home);
        content.addView(errorView, new FrameLayout.LayoutParams(-1, -1));
    }

    private void showError(int message) {
        failed = true;
        errorMessage.setText(message);
        errorView.setVisibility(View.VISIBLE);
        progress.setVisibility(View.GONE);
    }

    private void openExternal(String url) {
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            intent.addCategory(Intent.CATEGORY_BROWSABLE);
            startActivity(intent);
        } catch (ActivityNotFoundException e) {
            Toast.makeText(this, R.string.link_unavailable, Toast.LENGTH_SHORT).show();
        }
    }

    @Override
    public void onBackPressed() {
        handleBack();
    }

    private void handleBack() {
        if (webView.canGoBack()) webView.goBack();
        else if (!moveTaskToBack(true)) finish();
    }

    @Override
    protected void onSaveInstanceState(Bundle state) {
        webView.saveState(state);
        state.putBoolean("finishingSignIn", finishingSignIn);
        super.onSaveInstanceState(state);
    }

    @Override
    protected void onResume() {
        super.onResume();
        webView.onResume();
    }

    @Override
    protected void onPause() {
        CookieManager.getInstance().flush();
        webView.onPause();
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        ((android.view.ViewGroup) webView.getParent()).removeView(webView);
        webView.destroy();
        super.onDestroy();
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }
}

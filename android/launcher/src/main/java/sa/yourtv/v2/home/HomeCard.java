package sa.yourtv.v2.home;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.database.Cursor;
import android.graphics.Color;
import android.net.Uri;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import java.util.Collections;

/**
 * The screen page on the home screen, whole: the same page as the screensaver, with the same settings (from the
 * screensaver app's ConfigProvider, same signing key).
 */
final class HomeCard {
    private static final Uri CONFIG = Uri.parse("content://sa.yourtv.v2.screensaver.config");
    private static final String REPO = "https://raw.githubusercontent.com/jolyan20/YorTvNew/master/";

    private final Activity activity;
    private final ViewGroup parent;
    private final FrameLayout.LayoutParams params;
    private WebView web;
    private long pageAt = -1;
    private String url;
    private boolean front;   // the home screen is in front

    HomeCard(Activity activity, ViewGroup parent, FrameLayout.LayoutParams params) {
        this.activity = activity;
        this.parent = parent;
        this.params = params;
    }

    /** onResume: follow the current settings; a changed choice gets a fresh page. */
    void refresh() {
        front = true;
        String want = readUrl();
        long at = new java.io.File(activity.getFilesDir(), "web/tv.html").lastModified();
        if (!want.equals(url) || at != pageAt) { destroy(); create(want); pageAt = at; }   // new settings or a new page
        web.onResume();
        web.resumeTimers();
    }

    /** OK on the remote: the card on screen has its own action (Surat Al-Kahf), else `otherwise` (the apps) */
    void cardAction(Runnable otherwise) {
        if (web == null) { otherwise.run(); return; }
        web.evaluateJavascript("window.cardAction ? cardAction() : false", v -> { if (!"true".equals(v)) otherwise.run(); });
    }

    void navigate(int direction) { if (web != null) web.evaluateJavascript("window.navigateCard && navigateCard(" + direction + ")", null); }
    void focusCards(boolean on) { if (web != null) web.evaluateJavascript("document.querySelector('.week').classList.toggle('remote-focus'," + on + ")", null); }

    /** onPause: no timers or network while an app is in front. */
    void pause() {
        front = false;
        if (web != null) { web.onPause(); web.pauseTimers(); }
    }

    void destroy() {
        if (web == null) return;
        parent.removeView(web);
        web.destroy();
        web = null;
        url = null;
    }

    /** the screensaver's page with the screensaver's own settings: the home screen and the screensaver are one */
    private String readUrl() {
        String page = page();
        try (Cursor c = activity.getContentResolver().query(CONFIG, null, null, null, null)) {
            if (c == null || !c.moveToFirst() || c.getString(0) == null) return page + "#home=1";
            return page + "#" + c.getString(0) + "&home=1";
        } catch (RuntimeException e) {
            return page + "#home=1";
        }
    }

    /** the page as the screensaver last updated it from GitHub (copied over), else the one built into this app */
    private String page() {
        java.io.File out = new java.io.File(activity.getFilesDir(), "web/tv.html");
        try (java.io.InputStream in = activity.getContentResolver().openInputStream(android.net.Uri.withAppendedPath(CONFIG, "page"))) {
            if (in != null) {
                java.io.File tmp = new java.io.File(out.getParentFile(), "page.tmp");
                if (!out.getParentFile().isDirectory()) out.getParentFile().mkdirs();
                try (java.io.OutputStream o = new java.io.FileOutputStream(tmp)) {
                    byte[] buf = new byte[65536];
                    int n;
                    while ((n = in.read(buf)) > 0) o.write(buf, 0, n);
                }
                if (tmp.length() > 30_000 && tmp.renameTo(out)) return "file://" + out.getAbsolutePath();
            }
        } catch (Exception ignored) { }   // none newer than the apps (or not updated yet): the built-in page
        out.delete();   // an older copy would hide the page this update brought
        return "file:///android_asset/web/tv.html";
    }

    @SuppressLint("SetJavaScriptEnabled")
    @SuppressWarnings("deprecation")
    private void create(String u) {
        web = new WebView(activity);
        web.setBackgroundColor(Color.TRANSPARENT);
        web.setFocusable(false);
        web.setFocusableInTouchMode(false);
        web.setDescendantFocusability(ViewGroup.FOCUS_BLOCK_DESCENDANTS);
        web.setVerticalScrollBarEnabled(false);
        web.setHorizontalScrollBarEnabled(false);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.setWebViewClient(new WebViewClient() {
            // the page's fonts come from this app, and its photos, clock face and logos from the screensaver app, which
            // keeps one copy for both (PhotoCache.java there)
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                String s = r.getUrl().toString();
                if (!s.startsWith(REPO)) return null;
                String path = s.substring(REPO.length());
                try {
                    if (path.matches("assets/fonts/[A-Za-z0-9_-]+\\.woff2")) return answer("font/otf",
                        activity.getAssets().open("fonts/" + path.substring(13, path.length() - 6) + ".otf"));
                    if (path.matches("(photos|assets/watch|assets/logos)/[A-Za-z0-9_-]+\\.(jpg|svg)")) return answer(path.endsWith("svg") ? "image/svg+xml" : "image/jpeg",
                        activity.getContentResolver().openInputStream(android.net.Uri.withAppendedPath(CONFIG, path)));
                } catch (Exception ignored) { }   // the screensaver app is missing: from GitHub
                return null;
            }

            /** Android took the page's process, short of memory while an app was in front: unanswered, the home screen
             *  would close with it. A new page now, or when the home screen is back */
            @Override
            public boolean onRenderProcessGone(WebView v, android.webkit.RenderProcessGoneDetail d) {
                if (v == web) { destroy(); parent.postDelayed(() -> { if (front && web == null) refresh(); }, 3000); }
                return true;
            }

            private WebResourceResponse answer(String type, java.io.InputStream in) {
                return new WebResourceResponse(type, null, 200, "OK", Collections.singletonMap("Access-Control-Allow-Origin", "*"), in);
            }
        });
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(true);
        // same as the screensaver: the page calls its data APIs directly from file://
        s.setAllowFileAccessFromFileURLs(true);
        s.setAllowUniversalAccessFromFileURLs(true);
        s.setCacheMode(WebSettings.LOAD_NO_CACHE);
        parent.addView(web, 0, params);
        url = u;
        web.loadUrl(u);
    }
}

package sa.yourtv.v2.screensaver;

import android.app.Activity;
import android.content.SharedPreferences;
import android.os.Bundle;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowManager;
import android.webkit.WebView;
import android.widget.FrameLayout;

/**
 * Full-screen preview of the screensaver. Like the screensaver: OK or the phone page turns the Quran window
 * on and off, the volume keys change the volume, any other key closes it.
 */
public class MainActivity extends Activity {
    private WebView web;
    private QuranWindow quran;
    private FrameLayout root;
    static volatile boolean up = false;   // the screen is open (ControlServer: a message's clip plays here)

    private final SharedPreferences.OnSharedPreferenceChangeListener follow = (p, key) -> {
        if (quran == null) return;
        if (ControlStore.KEY_QURAN.equals(key) || "quranAt".equals(key) || "quranBox".equals(key)) quran.changed();   // on or off, with the other TVs
        else if ("display".equals(key)) quran.place();   // maybe a new size or place
        else if ("adhanPlay".equals(key)) quran.clip(p.getString(key, "{}"));
    };

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        ControlService.start(this);
        root = new FrameLayout(this);
        page();
        quran = new QuranWindow(root);
        setContentView(root);
        web.setSystemUiVisibility(View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
            | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
        ControlStore.prefs(this).registerOnSharedPreferenceChangeListener(follow);
        morning(getIntent());
    }

    @Override
    protected void onNewIntent(android.content.Intent i) {
        super.onNewIntent(i);
        morning(i);
    }

    @Override protected void onStart() { super.onStart(); if (quran != null) quran.away(false); }
    @Override protected void onStop() { if (quran != null) quran.away(true); super.onStop(); }   // another app is in front: silent here
    @Override protected void onResume() { super.onResume(); up = true; }
    @Override protected void onPause() { up = false; super.onPause(); }

    /** opened by the morning alarm: the screen on, and the adhkar in the window (up to 30 minutes);
     *  or for a message's YouTube clip: the clip in the window */
    @SuppressWarnings("deprecation")
    private void morning(android.content.Intent i) {
        String clip = i == null ? null : i.getStringExtra("clip");
        if (clip != null) {
            final int start = i.getIntExtra("start", 0), end = i.getIntExtra("end", 240);
            final long at = i.getLongExtra("at", ClockSync.now());
            root.postDelayed(() -> { if (quran != null) quran.playVideo(clip, start, end, at); }, 2500);
            return;
        }
        String video = i == null ? null : i.getStringExtra("alarmVideo");
        if (video == null) return;
        if (android.os.Build.VERSION.SDK_INT >= 27) setTurnScreenOn(true);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);
        root.postDelayed(() -> { if (quran != null) quran.playVideo(video, 0, 1800, ClockSync.now()); }, 3000);
    }

    private void page() {
        if (web != null) { root.removeView(web); web.destroy(); }
        web = ScreenView.create(this, () -> { if (web != null) page(); });
        root.addView(web, 0, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent e) {
        switch (e.getKeyCode()) {
            case KeyEvent.KEYCODE_DPAD_CENTER:
            case KeyEvent.KEYCODE_ENTER:
            case KeyEvent.KEYCODE_NUMPAD_ENTER:
            case KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE:
                if (e.getAction() == KeyEvent.ACTION_UP) {
                    if (web != null) web.evaluateJavascript("window.cardAction ? cardAction() : false", v -> {
                        if (!"true".equals(v) && quran != null) quran.ok();   // no card action: the stream
                    });
                    else if (quran != null) quran.ok();
                }
                return true;
            case KeyEvent.KEYCODE_DPAD_LEFT:     // the screens (family, each person): next and back
            case KeyEvent.KEYCODE_DPAD_RIGHT:
                if (e.getAction() == KeyEvent.ACTION_UP && web != null)
                    web.evaluateJavascript("window.navigateCard && navigateCard(" + (e.getKeyCode() == KeyEvent.KEYCODE_DPAD_LEFT ? 1 : -1) + ")", null);
                return true;
            case KeyEvent.KEYCODE_DPAD_UP:
            case KeyEvent.KEYCODE_DPAD_DOWN:
                if (e.getAction() == KeyEvent.ACTION_UP && web != null)
                    web.evaluateJavascript("window.switchScreen && switchScreen(" + (e.getKeyCode() == KeyEvent.KEYCODE_DPAD_DOWN ? 1 : -1) + ")", null);
                return true;
            case KeyEvent.KEYCODE_VOLUME_UP:
            case KeyEvent.KEYCODE_VOLUME_DOWN:
            case KeyEvent.KEYCODE_VOLUME_MUTE:
                return super.dispatchKeyEvent(e);
            default:
                if (e.getAction() == KeyEvent.ACTION_UP) finish();
                return true;
        }
    }

    @Override
    protected void onDestroy() {
        ControlStore.prefs(this).unregisterOnSharedPreferenceChangeListener(follow);
        if (quran != null) { quran.end(); quran = null; }
        if (web != null) { web.destroy(); web = null; }
        super.onDestroy();
    }
}

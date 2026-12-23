package sa.yourtv.v2.screensaver;

import android.annotation.SuppressLint;
import android.content.Context;
import android.media.AudioManager;
import android.os.SystemClock;
import android.view.Gravity;
import android.view.View;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.widget.FrameLayout;
import android.widget.TextView;

/**
 * The Quran channel's live broadcast from the Haram, over the screen page and always in the turning cards' place, whoever
 * turned it on. It is the broadcaster's own (LiveSource, LivePlayer) and nothing else: no YouTube, so no advertisements,
 * and no other sound stops it. Turned on, it stays on until it is turned off from the broadcast itself (OK, the phone
 * page, the settings, the home screen's «القرآن»): sync() runs every 2 s and brings it back after anything else: a lost
 * network, a stopped player, the adhan, a clip, the screen closed and opened again.
 * A YouTube clip (a message's, the morning adhkar) uses the same place.
 */
final class QuranWindow {
    private static final String ORIGIN = "https://jolyan20.github.io/YorTvNew/";
    private static final int BEAT_MS = 2000;
    /** the turning card on the page, 1920 wide: left, top, width, height (tests/page.test.mjs measures it). The broadcast
     *  fills it, its title over the picture; a clip is whole, at the top of the card, over the page's words */
    private static final int[] CARD = {56, 36, 712, 628};
    private static final int CLIP_HIGH = 400;

    private final FrameLayout root;
    private final Context app;
    private FrameLayout box;          // the window; one of the next two is in it
    private TextView note, heading;   // «يفتح البث…» and the broadcast's title, over it
    private LivePlayer live;
    private WebView web;              // a YouTube clip
    private boolean clip, away, ended;
    private long okAt;
    private final Runnable clipOver = this::endClip;
    private final AudioManager.OnAudioFocusChangeListener deaf = change -> { };   // whoever takes the sound, the broadcast goes on
    private static volatile QuranWindow shown;   // the window of the screen that is open on this TV
    private static volatile float shiftX, shiftY;
    private static volatile int high = CARD[3];
    private static volatile String title = "القرآن الكريم";
    private static volatile long heldUntil;      // the adhan or a recitation has the sound until then (elapsed ms)

    private final Runnable beat = new Runnable() {
        @Override public void run() {
            if (ended) return;
            sync();
            root.postDelayed(this, BEAT_MS);
        }
    };

    QuranWindow(FrameLayout root) {
        this.root = root;
        app = root.getContext().getApplicationContext();
        shown = this;
        root.postDelayed(beat, 2500);   // once the screen has its size
    }

    private static long now() { return SystemClock.elapsedRealtime(); }

    /** turned on, and its moment (the same on every TV) has come */
    private boolean wanted() {
        long wait = ControlStore.prefs(app).getLong("quranAt", 0) - ClockSync.now();
        boolean on = ControlStore.quran(app);
        return wait > 0 && wait < 10_000 ? box != null && !clip : on;   // until then, as it is
    }

    /** the window as it should be now */
    private void sync() {
        boolean want = wanted() && !away && !clip && now() >= heldUntil && root.getWidth() > 0;
        if (!want) { if (box != null && !clip) close(); return; }
        if (box == null) { openLive(); return; }
        if (live != null) live.beat();
    }

    /** turned on or off: on every TV at the same household moment (ClockSync) */
    void changed() {
        root.postDelayed(this::sync, Math.max(0, Math.min(10_000, ControlStore.prefs(app).getLong("quranAt", 0) - ClockSync.now())) + 20);
    }

    /** the remote's OK: a clip or the broadcast off with one press, the broadcast on with two (one press, to wake the
     *  screen or by mistake, played it on every TV). This TV only. */
    void ok() {
        if (clip) { endClip(); return; }
        if (ControlStore.quran(app)) { here(app, false); return; }
        long t = now();
        if (t - okAt < 4000) { okAt = 0; here(app, true); return; }
        okAt = t;
        try { android.widget.Toast.makeText(app, "اضغط «موافق» مرة ثانية لتشغيل قناة القرآن", android.widget.Toast.LENGTH_SHORT).show(); }
        catch (Exception ignored) { }
    }

    /** the remote's OK and the home screen's «القرآن»: on or off on this TV only (another TV is never started from
     *  here: it played «by itself» in the other room); with the household's clock, so it plays in step if both do */
    static void here(Context c, boolean on) {
        ControlStore.setQuran(c, on, ClockSync.now() + 300);
    }

    /** the phone page and the settings' row: the stream on or off on this TV and the others, 1.5 s from now on all of them */
    static void everywhere(Context c, boolean on) {
        long at = ClockSync.now() + 1500;
        ControlStore.setQuran(c, on, at);
        ControlSync.tell(c, "quran=" + (on ? 1 : 0) + "a" + at);
    }

    /** the screen page is about to sound the adhan or a recitation: the broadcast leaves it the TV's sound for that long
     *  at most, and is back by itself when the page says it is over (0). A clip ends: it is in the adhan's place */
    static void hold(final int seconds) {
        heldUntil = seconds <= 0 ? 0 : now() + seconds * 1000L;
        final QuranWindow q = shown;
        if (q != null) q.root.post(() -> { if (q.ended) return; if (seconds > 0) q.endClip(); q.sync(); });
    }

    /** a chime, a whistle or a message's tone: the broadcast goes on, lower for that moment */
    static void duck(final int ms) {
        final QuranWindow q = shown;
        if (q != null) q.root.post(() -> { q.volume(0.2f); q.root.removeCallbacks(q.loud); q.root.postDelayed(q.loud, ms); });
    }
    private final Runnable loud = () -> volume(1f);

    /** the page moves a few pixels now and then, so that nothing burns into the panel: the window goes with it (shares of
     *  the screen's width). It also says how high its card is (taller in a home without the children's line) and what
     *  the broadcast is called now (the Friday prayer, Taraweeh) */
    static void page(float x, float y, int cardHigh, String name) {
        shiftX = Math.max(-0.01f, Math.min(0.01f, x));
        shiftY = Math.max(-0.01f, Math.min(0.01f, y));
        if (cardHigh >= CLIP_HIGH && cardHigh <= 900) high = cardHigh;
        if (!name.isEmpty()) title = name.substring(0, Math.min(40, name.length()));
        final QuranWindow q = shown;
        if (q != null) q.root.post(() -> {
            if (q.box == null) return;
            if (q.heading != null) q.heading.setText(title);
            if (q.live != null && q.box.getLayoutParams().height != q.where().height) { q.box.setLayoutParams(q.where()); q.live.view.setLayoutParams(q.picture()); }
            q.box.animate().translationX(shiftX * q.root.getWidth()).translationY(shiftY * q.root.getWidth()).setDuration(1000);
        });
    }

    private void volume(float v) {
        if (live != null) live.volume(v);
    }

    /** is the broadcast on the screen now (the phone page tells «on» from «comes back with the screen») */
    static boolean playing() {
        QuranWindow q = shown;
        return q != null && !q.away && q.live != null && q.live.playing();
    }

    /** the screen went behind another app, or is in front again */
    void away(boolean on) {
        away = on;
        if (!on) shown = this;
        if (on) endClip();
        sync();
    }

    /** the screen is closing. The broadcast stays turned on: it opens again with the screen */
    void end() {
        ended = true;
        root.removeCallbacks(beat);
        root.removeCallbacks(clipOver);
        root.removeCallbacks(loud);
        close();
        if (shown == this) shown = null;
    }

    // ---- a YouTube clip for a while

    /** the page asked for a clip (ControlServer /api/clip) */
    void clip(String json) {
        try {
            org.json.JSONObject a = new org.json.JSONObject(json);
            if (ClockSync.now() - a.optLong("at") > 60_000) return;
            playVideo(a.getString("id"), a.optInt("start"), a.optInt("end", 240), a.optLong("at"));
        } catch (Exception ignored) { }
    }

    /** one video, in step on every TV: at household moment `at` + 2 s it is at `start`; the broadcast is back after it */
    void playVideo(String id, int start, int end, long at) {
        if (id == null || !id.matches("[A-Za-z0-9_-]{11}")) return;   // it is written into the player's page
        close();
        clip = true;
        ControlServer.rev++;   // the page makes room for it
        openWeb(id, start, end, at + 2000);
        root.removeCallbacks(clipOver);
        root.postDelayed(clipOver, (end - start + 5) * 1000L);
    }

    private void endClip() {
        root.removeCallbacks(clipOver);
        if (!clip) return;
        close();
        clip = false;
        ControlServer.rev++;
        sync();
    }

    // ---- the window

    private FrameLayout.LayoutParams where() {
        float k = root.getWidth() / 1920f;   // the page is drawn to the screen's width too
        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(Math.round(CARD[2] * k), Math.round((clip ? CLIP_HIGH : high) * k), Gravity.TOP | Gravity.LEFT);
        lp.setMargins(Math.round(CARD[0] * k), Math.round(CARD[1] * k), 0, 0);
        return lp;
    }

    /** the broadcast (16:9) is as high as the card, so its sides are cut. What the channel writes along its foot, the surah
     *  and the reciter, stays whole: it stands between 22 and 76 % of the picture's width, the date and the hour outside
     *  20 to 84 % */
    private FrameLayout.LayoutParams picture() {
        float k = root.getWidth() / 1920f, h = high * k, w = h * 16 / 9;
        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(Math.round(w), Math.round(h), Gravity.TOP | Gravity.LEFT);
        lp.leftMargin = -Math.round(w * Math.max(0.20f, 0.4925f - CARD[2] * k / w / 2));
        return lp;
    }

    /** the title over the top of the picture, on a shade that keeps it clear of a white one; darker in the corners, where
     *  the channel's own marks are cut */
    private TextView heading() {
        TextView t = NoticeBox.text(root.getContext(), title, "ThmanyahDisplay-Bold", 56, 0xFFF3C969);
        t.setGravity(Gravity.TOP | Gravity.CENTER_HORIZONTAL);
        t.setPadding(0, NoticeBox.px(app, 21), 0, 0);
        t.setSingleLine(true);
        android.graphics.drawable.GradientDrawable shade = new android.graphics.drawable.GradientDrawable(
            android.graphics.drawable.GradientDrawable.Orientation.TOP_BOTTOM, new int[]{0xCC000000, 0x99000000, 0});
        t.setBackground(new android.graphics.drawable.LayerDrawable(new android.graphics.drawable.Drawable[]{shade, corner(0f), corner(1f)}));
        return t;
    }

    private android.graphics.drawable.GradientDrawable corner(float x) {
        android.graphics.drawable.GradientDrawable g = new android.graphics.drawable.GradientDrawable();
        g.setGradientType(android.graphics.drawable.GradientDrawable.RADIAL_GRADIENT);
        g.setGradientCenter(x, 0.37f);
        g.setGradientRadius(NoticeBox.px(app, 124));
        g.setColors(new int[]{0xF5000000, 0xB3000000, 0});
        return g;
    }

    private void openBox(View inside, FrameLayout.LayoutParams size, String words) {
        final int round = NoticeBox.px(app, 18), below = clip ? round : 0;   // the card's corners: a clip has its top ones only
        box = new FrameLayout(root.getContext());
        box.setBackgroundColor(0xFF000000);
        box.setOutlineProvider(new android.view.ViewOutlineProvider() {
            @Override public void getOutline(View v, android.graphics.Outline o) {
                o.setRoundRect(0, 0, v.getWidth(), v.getHeight() + below, round);
            }
        });
        box.setClipToOutline(true);
        FrameLayout.LayoutParams all = new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT);
        box.addView(inside, size == null ? all : size);
        if (words != null) {
            TextView t = note = new TextView(root.getContext());
            t.setText(words);
            t.setBackgroundColor(0xFF000000);   // over the last picture of a broadcast that was cut off
            t.setTextColor(0xB3FFFFFF);
            t.setTextSize(android.util.TypedValue.COMPLEX_UNIT_SP, 13);
            t.setGravity(Gravity.CENTER);
            t.setTypeface(NoticeBox.font(app, "Thmanyah-Regular"));
            box.addView(t, all);
            box.addView(heading = heading(), new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, NoticeBox.px(app, 200), Gravity.TOP));
        }
        box.setTranslationX(shiftX * root.getWidth());
        box.setTranslationY(shiftY * root.getWidth());
        root.addView(box, where());
    }

    private void close() {
        if (live != null) { live.close(); live = null; }
        if (web != null) { box.removeView(web); web.destroy(); web = null; }
        if (box != null) { root.removeView(box); box = null; note = heading = null; }
        AudioManager am = (AudioManager) app.getSystemService(Context.AUDIO_SERVICE);
        if (am != null) am.abandonAudioFocus(deaf);
    }

    /** the broadcaster's own stream */
    private void openLive() {
        AudioManager am = (AudioManager) app.getSystemService(Context.AUDIO_SERVICE);
        if (am != null) am.requestAudioFocus(deaf, AudioManager.STREAM_MUSIC, AudioManager.AUDIOFOCUS_GAIN);   // another app's music stops for it
        live = new LivePlayer(root.getContext(), picture -> {   // the words go with the first picture, and are back while it is cut off
            if (note == null) return;
            if (!picture) note.setText("انقطع البث، ويعود وحده…");
            note.setVisibility(picture ? View.GONE : View.VISIBLE);
        });
        openBox(live.view, picture(), "يفتح البث…\nزر OK يغلقه");
    }

    /** YouTube's own player, for a clip */
    @SuppressLint("SetJavaScriptEnabled")
    private void openWeb(String id, int start, int end, long t0) {
        final WebView w = new WebView(root.getContext());
        w.setBackgroundColor(0xFF000000);
        w.setFocusable(false);
        w.setVerticalScrollBarEnabled(false);
        w.setHorizontalScrollBarEnabled(false);
        w.setOverScrollMode(View.OVER_SCROLL_NEVER);
        w.setWebChromeClient(new WebChromeClient());
        // no ads in the household's clips: the requests that fetch or count ads get an empty answer, so
        // YouTube's player goes straight to the video (an ad it cannot load is skipped)
        w.setWebViewClient(new android.webkit.WebViewClient() {
            @Override
            public android.webkit.WebResourceResponse shouldInterceptRequest(WebView v, android.webkit.WebResourceRequest r) {
                if (isAd(r.getUrl())) return new android.webkit.WebResourceResponse("text/plain", "utf-8", 204, "No Content",
                    java.util.Collections.<String, String>emptyMap(), new java.io.ByteArrayInputStream(new byte[0]));
                return super.shouldInterceptRequest(v, r);
            }

            @Override
            public boolean onRenderProcessGone(WebView v, android.webkit.RenderProcessGoneDetail d) {   // as in ScreenView
                root.post(() -> { if (web == w) endClip(); });
                return true;
            }
        });
        WebSettings s = w.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);   // OK on the remote is the gesture
        // the IFrame API, kept in step with the other TVs: the clip sits at the place the household clock gives it. Paused
        // by another sound, it plays on.
        String html = "<!doctype html><html><head><meta name='viewport' content='width=device-width,initial-scale=1'>"
            + "<style>html,body{margin:0;height:100%;background:#000;overflow:hidden}#p,iframe{border:0;width:100%;height:100%}</style>"
            + "</head><body><div id='p'></div><script>var P,OFF=" + ClockSync.offset + ",START=" + start + ",END=" + end + ",T0=" + t0 + ";"
            + "function hnow(){return Date.now()+OFF}"
            + "function onYouTubeIframeAPIReady(){var v={autoplay:1,controls:0,modestbranding:1,rel:0,playsinline:1,start:START,end:END};"
            + "P=new YT.Player('p',{host:'https://www.youtube-nocookie.com',width:'100%',height:'100%',videoId:'" + id + "',playerVars:v,events:{onReady:function(e){e.target.playVideo();setInterval(step,2000)}}})}"
            + "function step(){if(!P||!P.getCurrentTime)return;var c=P.getCurrentTime(),s=P.getPlayerState();if(s==2)P.playVideo();"
            + "var w=START+(hnow()-T0)/1000;if(w>START+.5&&w<END&&Math.abs(c-w)>.4)P.seekTo(w,true)}"
            + "</script><script src='https://www.youtube.com/iframe_api'></script></body></html>";
        web = w;
        openBox(w, null, null);
        w.loadDataWithBaseURL(ORIGIN, html, "text/html", "utf-8", null);
    }

    /** a clip is playing in the cards' place */
    static boolean clipUp() {
        QuranWindow q = shown;
        return q != null && q.clip;
    }

    private static final String[] AD_HOSTS = {"doubleclick.net", "googlesyndication.com", "googleadservices.com",
        "googletagservices.com", "imasdk.googleapis.com", "pagead2.googlesyndication.com", "ad.youtube.com", "ads.youtube.com"};
    private static final String[] AD_PATHS = {"/pagead/", "/api/stats/ads", "/ptracking", "/get_midroll_", "/youtubei/v1/player/ad_break",
        "/generate_204?ad", "/api/stats/atr", "/ad_data_", "/pcs/activeview"};

    /** an ad, or its counting: never the video, the player or its pages */
    static boolean isAd(android.net.Uri u) {
        String host = String.valueOf(u.getHost()), path = String.valueOf(u.getPath()) + (u.getQuery() == null ? "" : "?" + u.getQuery());
        for (String h : AD_HOSTS) if (host.equals(h) || host.endsWith("." + h)) return true;
        if (host.endsWith("youtube.com") || host.endsWith("youtube-nocookie.com") || host.endsWith("googlevideo.com"))
            for (String p : AD_PATHS) if (path.startsWith(p) || path.contains(p)) return true;
        return host.endsWith("googlevideo.com") && path.contains("ctier=L") && path.contains("&oad=");   // an ad's own video stream
    }
}

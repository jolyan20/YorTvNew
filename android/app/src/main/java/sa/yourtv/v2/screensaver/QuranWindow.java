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

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * The Quran channel's live broadcast from the Haram in a small window over the screen page (or in the cards' place).
 * It is the broadcaster's own (LiveSource, LivePlayer): no advertisements, and no other sound stops it. YouTube's
 * channel stands in only while that one cannot be had. Turned on, it stays on until it is turned off from the
 * broadcast itself (OK, the phone page, the settings, the home screen's «القرآن»): sync() runs every 2 s and brings it
 * back after anything else: a lost network, a stopped player, the adhan, a clip, the screen closed and opened again.
 * A YouTube clip (a message's, the morning adhkar) uses the same window.
 */
final class QuranWindow {
    /** «القرآن الكريم» (youtube.com/@AlQuran-Official), Makkah live, picked by the household: its current
     *  live video, and the one they chose if that cannot be looked up */
    private static final String CHANNEL = "UCqDUJp6Z4wyFkDJGqd0EP4Q";
    private static final String FALLBACK_VIDEO = "m68ZBweM1gg";
    private static final String ORIGIN = "https://jolyan20.github.io/YorTvNew/";
    private static final int BEAT_MS = 2000, GIVE_UP = 4;

    private final FrameLayout root;
    private final Context app;
    private FrameLayout box;          // the window; one of the next two is in it
    private LivePlayer live;
    private WebView web;              // YouTube: a clip, or the channel standing in
    private boolean clip, away, ended;
    private int standIns;   // times YouTube stood in with no good opening of the broadcaster between them
    private long tubeSince, tubeSeen, tubeTry;   // the stand-in: up since, last seen playing, the broadcaster last asked again
    private long okAt;
    private final Runnable clipOver = this::endClip;
    private final AudioManager.OnAudioFocusChangeListener deaf = change -> { };   // whoever takes the sound, the broadcast goes on
    private static volatile QuranWindow shown;   // the window of the screen that is open on this TV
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
        if (live != null) {
            live.beat();
            if (live.playing() && live.fails() == 0) standIns = 0;
            if (live.fails() >= GIVE_UP && live.fails() % GIVE_UP == 0 && !live.playing()) tryYouTube();
        } else standIn();
    }

    /** turned on or off, or moved: on every TV at the same household moment (ClockSync) */
    void changed() {
        place();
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
     *  at most, and is back by itself when the page says it is over (0) */
    static void hold(int seconds) {
        heldUntil = seconds <= 0 ? 0 : now() + seconds * 1000L;
        final QuranWindow q = shown;
        if (q != null) q.root.post(() -> { if (!q.ended) q.sync(); });
    }

    /** a chime, a whistle or a message's tone: the broadcast goes on, lower for that moment */
    static void duck(final int ms) {
        final QuranWindow q = shown;
        if (q != null) q.root.post(() -> { q.volume(0.2f); q.root.removeCallbacks(q.loud); q.root.postDelayed(q.loud, ms); });
    }
    private final Runnable loud = () -> volume(1f);

    private void volume(float v) {
        if (live != null) live.volume(v);
        else if (web != null && !clip) web.evaluateJavascript("P&&P.setVolume&&P.setVolume(" + Math.round(v * 100) + ")", null);
    }

    /** where the broadcast on the screen comes from: «live», «youtube», or nothing */
    static String by() {
        QuranWindow q = shown;
        return !playing() ? "" : q != null && q.live != null ? "live" : "youtube";
    }

    /** is the broadcast on the screen now (the phone page tells «on» from «comes back with the screen») */
    static boolean playing() {
        QuranWindow q = shown;
        return q != null && !q.away && !q.clip && (q.live != null && q.live.playing() || q.web != null && now() - q.tubeSeen < 10_000);
    }

    /** the leading TV's place in YouTube's stream: this TV's window seeks to stay with it */
    static void follow(final long pos, final long at) {
        final QuranWindow q = shown;
        if (q == null || ClockSync.leader) return;
        q.root.post(() -> { if (q.web != null && !q.clip) q.web.evaluateJavascript("OFF=" + ClockSync.offset + ";follow(" + pos + "," + at + ")", null); });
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
        openWeb(id, start, end, at + 2000);
        root.removeCallbacks(clipOver);
        root.postDelayed(clipOver, (end - start + 5) * 1000L);
    }

    private void endClip() {
        root.removeCallbacks(clipOver);
        if (!clip) return;
        close();
        clip = false;
        sync();
    }

    // ---- the window

    private FrameLayout.LayoutParams where(boolean inCard) {
        float[] card = inCard ? cardBox(app) : null;
        if (card != null) {   // the Haram's broadcast by itself: over the turning card's picture
            FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(Math.round(card[2] * root.getWidth()), Math.round(card[3] * root.getHeight()), Gravity.TOP | Gravity.LEFT);
            lp.setMargins(Math.round(card[0] * root.getWidth()), Math.round(card[1] * root.getHeight()), 0, 0);
            return lp;
        }
        // size and place from the phone page (display.quranSize s|m|l, display.quranPos tc|tr|tl|bc|br|bl)
        org.json.JSONObject d = ControlStore.state(app).optJSONObject("display");
        String size = d == null ? "s" : d.optString("quranSize", "s"), pos = d == null ? "tc" : d.optString("quranPos", "tc");
        float share = "l".equals(size) ? 0.42f : "m".equals(size) ? 0.33f : 0.25f;
        int width = (int) (root.getWidth() * share);
        int g = (pos.startsWith("b") ? Gravity.BOTTOM : Gravity.TOP)
              | (pos.endsWith("r") ? Gravity.RIGHT : pos.endsWith("l") ? Gravity.LEFT : Gravity.CENTER_HORIZONTAL);
        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(width, width * 9 / 16, g);
        int mx = (int) (root.getWidth() * 0.03f), my = (int) (root.getHeight() * 0.035f);
        lp.setMargins(mx, my, mx, my);
        return lp;
    }

    /** a new size or place while it plays: moved, not started again */
    void place() {
        if (box == null || clip) return;
        FrameLayout.LayoutParams lp = where(true), was = (FrameLayout.LayoutParams) box.getLayoutParams();
        if (lp.width == was.width && lp.height == was.height && lp.gravity == was.gravity && lp.leftMargin == was.leftMargin && lp.topMargin == was.topMargin) return;
        box.setLayoutParams(lp);
        box.invalidateOutline();
    }

    private void openBox(View inside, String note) {
        final int round = NoticeBox.px(app, 18);   // the panels' corners; in the card's place only the top ones
        box = new FrameLayout(root.getContext());
        box.setBackgroundColor(0xFF000000);
        box.setOutlineProvider(new android.view.ViewOutlineProvider() {
            @Override public void getOutline(View v, android.graphics.Outline o) {
                o.setRoundRect(0, 0, v.getWidth(), v.getHeight() + (!clip && cardBox(app) != null ? round : 0), round);
            }
        });
        box.setClipToOutline(true);
        FrameLayout.LayoutParams all = new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT);
        box.addView(inside, all);
        if (note != null) {
            TextView t = new TextView(root.getContext());
            t.setText(note);
            t.setTextColor(0xB3FFFFFF);
            t.setTextSize(android.util.TypedValue.COMPLEX_UNIT_SP, 13);
            t.setGravity(Gravity.CENTER);
            t.setTypeface(NoticeBox.font(app, "Thmanyah-Regular"));
            box.addView(t, all);
        }
        root.addView(box, where(!clip));
    }

    private void close() {
        if (live != null) { live.close(); live = null; }
        if (web != null) { box.removeView(web); web.destroy(); web = null; }
        if (box != null) { root.removeView(box); box = null; }
        AudioManager am = (AudioManager) app.getSystemService(Context.AUDIO_SERVICE);
        if (am != null) am.abandonAudioFocus(deaf);
    }

    /** the broadcaster's own stream */
    private void openLive() {
        AudioManager am = (AudioManager) app.getSystemService(Context.AUDIO_SERVICE);
        if (am != null) am.requestAudioFocus(deaf, AudioManager.STREAM_MUSIC, AudioManager.AUDIOFOCUS_GAIN);   // another app's music stops for it
        live = new LivePlayer(root.getContext(), () -> { if (box != null && box.getChildCount() > 1) box.removeViewAt(1); });   // the words go with the first picture
        openBox(live.view, "يفتح البث…");
    }

    /** the broadcaster cannot be had: YouTube's channel, if there is a network at all */
    private void tryYouTube() {
        final LivePlayer tired = live;
        if (now() - tubeTry < 20_000) return;
        tubeTry = now();
        new Thread(() -> {
            final String id = liveVideoId();
            root.post(() -> {
                if (id == null || ended || live != tired || live == null || live.playing()) return;
                close();
                standIns++;
                tubeSince = tubeSeen = tubeTry = now();
                openWeb(null, 0, 0, 0);
            });
        }, "live-stand-in").start();
    }

    /** while YouTube stands in: the broadcaster is asked again after 5 minutes, then 10, 20… up to an hour (it cuts YouTube
     *  for some seconds when it answers and still cannot be played), every minute if YouTube is silent too */
    private void standIn() {
        boolean silent = now() - tubeSeen > 30_000;
        if (now() - tubeTry < (silent ? 60_000 : Math.min(3_600_000, 300_000L << Math.max(0, Math.min(4, standIns - 1))))) return;
        tubeTry = now();
        final WebView mine = web;
        new Thread(() -> {
            boolean ok = true;
            try { LiveSource.open(); } catch (Exception e) { ok = false; }
            LiveSource.opened();
            final boolean back = ok || silent;   // silent: start over from the beginning
            root.post(() -> { if (back && !ended && web == mine && !clip) { close(); sync(); } });
        }, "live-back").start();
    }

    /** YouTube's own player: `fixed` for a clip, null for the channel's stream */
    @SuppressLint("SetJavaScriptEnabled")
    private void openWeb(final String fixed, final int start, final int end, final long t0) {
        final WebView w = new WebView(root.getContext());
        w.setBackgroundColor(0xFF000000);
        w.setFocusable(false);
        w.setVerticalScrollBarEnabled(false);
        w.setHorizontalScrollBarEnabled(false);
        w.setOverScrollMode(View.OVER_SCROLL_NEVER);
        w.setWebChromeClient(new WebChromeClient());
        // no ads in the household's clips and streams: the requests that fetch or count ads get an empty answer, so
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
                root.post(() -> { if (web != w) return; if (clip) endClip(); else { close(); sync(); } });
                return true;
            }
        });
        WebSettings s = w.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);   // OK on the remote is the gesture
        // the IFrame API, kept in step with the other TVs: a set video sits at the place the household clock gives it;
        // the live stream follows the leading TV, which tells its place every 2 s. Paused by another sound, it plays on.
        final String html = "<!doctype html><html><head><meta name='viewport' content='width=device-width,initial-scale=1'>"
            + "<style>html,body{margin:0;height:100%;background:#000;overflow:hidden}#p,iframe{border:0;width:100%;height:100%}</style>"
            + "</head><body><div id='p'></div><script>var P,OFF=__OFF__,FIXED=__FIXED__,START=__START__,END=__END__,T0=__T0__;"
            + "function hnow(){return Date.now()+OFF}"
            + "function onYouTubeIframeAPIReady(){var v={autoplay:1,controls:0,modestbranding:1,rel:0,playsinline:1};if(FIXED){v.start=START;v.end=END}"
            + "P=new YT.Player('p',{host:'https://www.youtube-nocookie.com',width:'100%',height:'100%',videoId:'__ID__',playerVars:v,events:{onReady:function(e){e.target.playVideo();setInterval(step,2000)}}})}"
            + "function step(){if(!P||!P.getCurrentTime)return;var c=P.getCurrentTime(),s=P.getPlayerState();if(s==2||(!FIXED&&s!=1&&s!=3))P.playVideo();"
            + "if(FIXED){var w=START+(hnow()-T0)/1000;if(w>START+.5&&w<END&&Math.abs(c-w)>.4)P.seekTo(w,true)}"
            + "else if(window.Bridge&&s==1)Bridge.at(Math.round(c*1000),hnow())}"
            + "function follow(pos,at){if(!P||!P.getCurrentTime||P.getPlayerState()!=1)return;var w=pos/1000+(hnow()-at)/1000,c=P.getCurrentTime();if(Math.abs(c-w)>.35)P.seekTo(w,true)}"
            + "</script><script src='https://www.youtube.com/iframe_api'></script></body></html>";
        web = w;
        openBox(w, null);
        w.addJavascriptInterface(new Object() {   // the leading TV tells the others where the live stream is
            @android.webkit.JavascriptInterface public void at(long pos, long household) {
                tubeSeen = SystemClock.elapsedRealtime();
                if (ClockSync.leader) ControlSync.tell(app, "qt=" + pos + "a" + household);
            }
        }, "Bridge");
        // YouTube no longer plays the channel's generic live link in an embed: find today's live video first
        new Thread(() -> {
            String id = fixed != null ? fixed : liveVideoId();
            final String page = html.replace("__ID__", id != null ? id : FALLBACK_VIDEO).replace("__OFF__", String.valueOf(ClockSync.offset))
                .replace("__FIXED__", fixed != null ? "true" : "false").replace("__START__", String.valueOf(start)).replace("__END__", String.valueOf(end))
                .replace("__T0__", String.valueOf(t0));
            w.post(() -> { if (web == w) w.loadDataWithBaseURL(ORIGIN, page, "text/html", "utf-8", null); });
        }).start();
    }

    /** the cards' place on the screen page (ControlStore.setQuranCard), or null when it is not wanted there or makes no sense */
    private static float[] cardBox(Context c) {
        String[] v = ControlStore.prefs(c).getString("quranBox", "").split(",");
        if (v.length != 4) return null;
        float[] f = new float[4];
        try { for (int i = 0; i < 4; i++) f[i] = Float.parseFloat(v[i]); } catch (NumberFormatException e) { return null; }
        boolean fits = f[0] >= 0 && f[1] >= 0 && f[2] >= 0.15f && f[3] >= 0.15f && f[0] + f[2] <= 1.01f && f[1] + f[3] <= 1.01f;
        return fits ? f : null;
    }

    /** The channel's live video id, from its /live page; null when offline or not live. */
    private static String liveVideoId() {
        HttpURLConnection con = null;
        try {
            con = (HttpURLConnection) new URL("https://www.youtube.com/channel/" + CHANNEL + "/live").openConnection();
            con.setConnectTimeout(10000);
            con.setReadTimeout(15000);
            con.setRequestProperty("User-Agent", "Mozilla/5.0");
            con.setRequestProperty("Accept-Language", "ar");
            InputStream in = con.getInputStream();
            ByteArrayOutputStream b = new ByteArrayOutputStream();
            byte[] buf = new byte[16384];
            int n;
            while ((n = in.read(buf)) > 0 && b.size() < 2_000_000) b.write(buf, 0, n);
            in.close();
            Matcher m = Pattern.compile("<link rel=\"canonical\" href=\"https://www\\.youtube\\.com/watch\\?v=([A-Za-z0-9_-]{11})")
                .matcher(b.toString("UTF-8"));
            return m.find() ? m.group(1) : null;
        } catch (Exception e) {
            return null;
        } finally {
            if (con != null) con.disconnect();
        }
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

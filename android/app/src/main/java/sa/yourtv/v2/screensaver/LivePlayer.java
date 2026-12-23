package sa.yourtv.v2.screensaver;

import android.content.Context;
import android.graphics.SurfaceTexture;
import android.media.AudioAttributes;
import android.media.MediaPlayer;
import android.media.PlaybackParams;
import android.net.Uri;
import android.os.Build;
import android.os.SystemClock;
import android.view.Surface;
import android.view.TextureView;

/**
 * Plays LiveSource in the Quran window with Android's own player. Unlike a web player it does not stop when
 * something else takes the TV's sound (the adhan, a chime or a message in the page next to it): that is what
 * silenced the YouTube player for good. Whatever stops it, beat() (every 2 s, from QuranWindow) starts it again.
 *
 * In step with the household's other TVs: each piece says when it was filmed, and every TV plays it BEHIND ms after
 * that by the household's clock.
 */
final class LivePlayer implements TextureView.SurfaceTextureListener {
    private static final long BEHIND = 20_000;

    final TextureView view;
    private final Context c;
    private final Runnable onPicture;
    private final boolean paired;
    private SurfaceTexture texture;
    private Surface surface;
    private MediaPlayer mp;
    private boolean closed, playing;
    private int turn;                  // every opening has its number: late answers of an older one are ignored
    private int fails;
    private long nextOpen;             // when to open again after a failure (elapsed ms)
    private long openedAt, filmed, zero;
    private int seen;
    private long seenAt, playedFrom;
    private float volume = 1f, speed = 1f;

    LivePlayer(Context c, Runnable onPicture) {
        this.c = c;
        this.onPicture = onPicture;
        paired = !ControlStore.prefs(c).getString("syncPeers", "").isEmpty();
        view = new TextureView(c);
        view.setSurfaceTextureListener(this);
    }

    /** openings that failed one after another */
    int fails() { return fails; }

    boolean playing() { return playing; }

    void volume(float v) {
        volume = v;
        if (mp != null) try { mp.setVolume(v, v); } catch (IllegalStateException ignored) { }
    }

    private static long now() { return SystemClock.elapsedRealtime(); }

    private void open() {
        final int mine = ++turn;
        openedAt = now();
        nextOpen = Long.MAX_VALUE;
        new Thread(() -> {
            long at = 0;
            boolean ok = true;
            try { at = LiveSource.open(); } catch (Exception e) { ok = false; }
            final long first = at;
            final boolean found = ok;
            view.post(() -> { if (!closed && mine == turn) { if (found) prepare(mine, first); else again(); } });
        }, "live-open").start();
    }

    private void prepare(final int mine, long first) {
        filmed = first;
        try {
            mp = new MediaPlayer();
            mp.setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA)
                .setContentType(AudioAttributes.CONTENT_TYPE_MOVIE).build());
            mp.setSurface(surface);
            mp.setVolume(volume, volume);
            mp.setOnErrorListener((p, what, extra) -> { if (mine == turn) again(); return true; });
            mp.setOnCompletionListener(p -> { if (mine == turn) again(); });
            mp.setOnInfoListener((p, what, extra) -> {
                if (mine == turn && what == MediaPlayer.MEDIA_INFO_VIDEO_RENDERING_START) onPicture.run();
                return false;
            });
            mp.setOnPreparedListener(p -> {
                if (mine != turn) return;
                LiveSource.opened();
                long wait = filmed == 0 ? 0 : filmed + BEHIND - ClockSync.now();   // the household's moment for this piece
                view.postDelayed(() -> { if (mine == turn) begin(); }, Math.max(0, Math.min(BEHIND, wait)));
            });
            mp.setDataSource(c, Uri.parse("http://127.0.0.1:" + ControlStore.PORT + "/live.m3u8"));
            mp.prepareAsync();
        } catch (Exception e) {
            again();
        }
    }

    private void begin() {
        try {
            mp.start();
            seen = mp.getCurrentPosition();
            zero = filmed - seen;
            speed = 1f;
            playing = true;
            seenAt = playedFrom = now();
        } catch (IllegalStateException e) {
            again();
        }
    }

    /** every 2 s: open what is due, notice a picture that stands still, stay with the other TVs */
    void beat() {
        if (closed || texture == null) return;
        if (mp == null && now() >= nextOpen) { open(); return; }
        if (!playing) { if (nextOpen == Long.MAX_VALUE && now() - openedAt > 45_000) again(); return; }
        try {
            int pos = mp.getCurrentPosition();
            if (pos != seen) { seen = pos; seenAt = now(); if (seenAt - playedFrom > 15_000) fails = 0; }
            else if (now() - seenAt > 12_000) { again(); return; }
            else if (!mp.isPlaying()) mp.start();
            if (paired && filmed != 0 && Build.VERSION.SDK_INT >= 23) step(ClockSync.now() - BEHIND - (zero + pos));
        } catch (IllegalStateException e) {
            again();
        }
    }

    /** `late` ms behind the other TVs (or ahead): 2 % faster or slower until together, which nobody hears; no jump */
    private void step(long late) {
        float want = Math.abs(late) < 80 ? 1f : Math.abs(late) > 250 || speed != 1f ? (late > 0 ? 1.02f : 0.98f) : 1f;
        if (want == speed) return;
        try { mp.setPlaybackParams(new PlaybackParams().setSpeed(want).setPitch(1f)); speed = want; }
        catch (RuntimeException e) { filmed = 0; }   // this TV's player keeps one speed only
    }

    /** closed and opened again: after 1 s, then 2, 4… and never more than half a minute */
    private void again() {
        release();
        fails++;
        nextOpen = now() + Math.min(30_000, 500L << Math.min(6, fails));
    }

    private void release() {
        turn++;
        playing = false;
        final MediaPlayer old = mp;
        mp = null;
        if (old != null) new Thread(old::release, "live-release").start();   // it can take a second on a weak TV
    }

    void close() {
        closed = true;
        release();
    }

    @Override public void onSurfaceTextureAvailable(SurfaceTexture t, int w, int h) {
        texture = t;
        surface = new Surface(t);
        nextOpen = 0;
        beat();
    }

    @Override public void onSurfaceTextureSizeChanged(SurfaceTexture t, int w, int h) { }

    @Override public boolean onSurfaceTextureDestroyed(SurfaceTexture t) {
        texture = null;
        release();
        surface.release();
        return true;
    }

    @Override public void onSurfaceTextureUpdated(SurfaceTexture t) { }
}

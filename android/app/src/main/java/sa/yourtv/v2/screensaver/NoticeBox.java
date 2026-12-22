package sa.yourtv.v2.screensaver;

import android.content.Context;
import android.graphics.PixelFormat;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.provider.Settings;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;

/**
 * One look for whatever shows over other apps, the screen's own (docs/home-design.md): a dark panel with a coloured
 * title and its icon, a thin line, the words, and a quiet last line. Sizes are the design's pixels, 1920 wide.
 */
final class NoticeBox {
    static final int GOLD = 0xFFF3C969, RED = 0xFFFF7A6B, ORANGE = 0xFFF2963C, PURPLE = 0xFFC39BF5, GREEN = 0xFF8FD19E,
        BLUE = 0xFF8FB0F5, PINK = 0xFFF0A3BD;
    private static final int PANEL = 0xF50B1C17, SOFT = 0xFFB9C6C0, LINE = 0x24FFFFFF;

    private NoticeBox() {}

    /** «العرض فوق التطبيقات», without which nothing can be shown over another app */
    static boolean allowed(Context c) { return Build.VERSION.SDK_INT < 23 || Settings.canDrawOverlays(c); }

    static int px(Context c, float v) { return Math.round(v * c.getResources().getDisplayMetrics().widthPixels / 1920f); }

    /** the screen's fonts, from the app's own files: Thmanyah-Regular, Thmanyah-Medium, ThmanyahDisplay-Bold */
    static Typeface font(Context c, String name) {
        try { return Typeface.createFromAsset(c.getAssets(), "fonts/" + name + ".otf"); } catch (RuntimeException e) { return Typeface.DEFAULT_BOLD; }
    }

    static GradientDrawable panel(Context c, float radius, int color) {
        GradientDrawable g = new GradientDrawable();
        g.setCornerRadius(px(c, radius));
        g.setColor(color);
        return g;
    }

    static TextView text(Context c, String s, String font, float size, int color) {
        TextView t = new TextView(c);
        t.setText(s);
        t.setTypeface(font(c, font));
        t.setTextSize(TypedValue.COMPLEX_UNIT_PX, px(c, size));
        t.setTextColor(color);
        t.setIncludeFontPadding(false);
        t.setGravity(Gravity.START | Gravity.CENTER_VERTICAL);
        return t;
    }

    /** a window over the app in front; one that takes no keys unless Dismiss.byRemote is asked for */
    static WindowManager.LayoutParams window(int width, int gravity, boolean keys) {
        WindowManager.LayoutParams lp = new WindowManager.LayoutParams(width, WindowManager.LayoutParams.WRAP_CONTENT,
            Build.VERSION.SDK_INT >= 26 ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY : WindowManager.LayoutParams.TYPE_PHONE,
            keys ? WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL
                 : WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE, PixelFormat.TRANSLUCENT);
        lp.gravity = gravity;
        lp.windowAnimations = android.R.style.Animation_Toast;   // fades in and out, no jump
        return lp;
    }

    private static LinearLayout row(Context c, View start, String end) {
        LinearLayout r = new LinearLayout(c);
        r.setGravity(Gravity.CENTER_VERTICAL);
        r.addView(start, new LinearLayout.LayoutParams(0, -2, 1));
        r.addView(text(c, end, "Thmanyah-Regular", 18, SOFT));
        return r;
    }

    private static void line(Context c, LinearLayout box, float top, float bottom) {
        View l = new View(c);
        l.setBackgroundColor(LINE);
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(-1, Math.max(1, px(c, 1)));
        p.topMargin = px(c, top);
        p.bottomMargin = px(c, bottom);
        box.addView(l, p);
    }

    /**
     * Shows a notice and gives its view (null when it cannot be shown); `hide` runs when the remote hides it.
     * big: the phone's message, wide, at the top, with a bar that shortens until `until`; otherwise small, in a corner.
     */
    static View show(final Context c, boolean big, int gravity, int icon, int color, String title, String end, String words,
                     String foot, String footEnd, final long from, final long until, Runnable hide) {
        if (!allowed(c)) return null;
        final LinearLayout b = new LinearLayout(c);
        b.setOrientation(LinearLayout.VERTICAL);
        b.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);
        b.setBackground(panel(c, big ? 24 : 16, PANEL));
        b.setPadding(px(c, big ? 30 : 22), px(c, big ? 18 : 14), px(c, big ? 30 : 22), px(c, big ? 22 : 14));
        LinearLayout head = new LinearLayout(c);
        head.setGravity(Gravity.CENTER_VERTICAL);
        ImageView i = new ImageView(c);
        i.setImageResource(icon);
        i.setColorFilter(color);
        LinearLayout.LayoutParams ip = new LinearLayout.LayoutParams(px(c, big ? 32 : 28), px(c, big ? 32 : 28));
        ip.setMarginEnd(px(c, 12));
        head.addView(i, ip);
        head.addView(text(c, title, "Thmanyah-Medium", 22, color));
        b.addView(row(c, head, end));
        line(c, b, big ? 10 : 9, big ? 12 : 10);
        TextView w = text(c, words, big ? "ThmanyahDisplay-Bold" : "Thmanyah-Medium", big ? 40 : 22, 0xFFFFFFFF);
        w.setLineSpacing(px(c, big ? 14 : 6), 1);
        if (big) w.setGravity(Gravity.CENTER);
        b.addView(w, new LinearLayout.LayoutParams(-1, -2));
        if (big) line(c, b, 12, 10);
        LinearLayout last = row(c, text(c, foot, "Thmanyah-Regular", 18, SOFT), footEnd);
        if (!big) last.setPadding(0, px(c, 6), 0, 0);
        b.addView(last);
        if (big) {
            final View bar = new View(c);
            bar.setBackgroundColor(color);
            LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(-1, px(c, 4));
            p.topMargin = px(c, 12);
            b.addView(bar, p);
            bar.post(new Runnable() {   // once a second: a weak TV is playing a video under it
                @Override public void run() {
                    bar.setPivotX(bar.getWidth());
                    bar.setScaleX(Math.max(0f, Math.min(1f, (until - System.currentTimeMillis()) / (float) Math.max(1, until - from))));
                    if (bar.isAttachedToWindow()) bar.postDelayed(this, 1000);
                }
            });
        }
        WindowManager.LayoutParams lp = window(px(c, big ? 840 : 480), gravity, true);
        lp.x = big ? 0 : px(c, 48);
        lp.y = px(c, 40);
        Dismiss.byRemote(b, hide);
        try { ((WindowManager) c.getSystemService(Context.WINDOW_SERVICE)).addView(b, lp); } catch (Exception e) { return null; }
        b.requestFocus();
        return b;
    }

    static void remove(Context c, View b) {
        if (b == null) return;
        try { ((WindowManager) c.getSystemService(Context.WINDOW_SERVICE)).removeView(b); } catch (Exception ignored) { }
    }
}

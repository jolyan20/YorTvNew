package sa.yourtv.v2.screensaver;

import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

/**
 * The update's download on the screen, in Arabic: «يُنزَّل التحديث (2 من 2) · 45%» over a bar that fills from
 * the right, at the bottom of whatever is on the TV. Gone once the download ends (Android's own «تثبيت» follows).
 */
final class UpdateProgress {
    private static final Handler main = new Handler(Looper.getMainLooper());
    private static View box;
    private static TextView line;
    private static View fill;
    private static FrameLayout track;

    private UpdateProgress() {}

    /** pct 0..100; part and parts: which file of how many */
    static void show(Context ctx, int part, int parts, int pct) {
        final Context c = ctx.getApplicationContext();
        main.post(() -> {
            if (!NoticeBox.allowed(c)) return;
            if (box == null) build(c);
            if (box == null) return;
            line.setText("يُنزَّل التحديث" + (parts > 1 ? " (" + part + " من " + parts + ")" : "") + " · " + pct + "%");
            track.post(() -> {
                FrameLayout.LayoutParams lp = (FrameLayout.LayoutParams) fill.getLayoutParams();
                lp.width = track.getWidth() * Math.max(0, Math.min(100, pct)) / 100;
                fill.setLayoutParams(lp);
            });
        });
    }

    static void hide() {
        main.post(() -> {
            if (box == null) return;
            NoticeBox.remove(box.getContext(), box);
            box = null;
        });
    }

    private static void build(Context c) {
        LinearLayout b = new LinearLayout(c);
        b.setOrientation(LinearLayout.VERTICAL);
        b.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);
        b.setPadding(NoticeBox.px(c, 30), NoticeBox.px(c, 18), NoticeBox.px(c, 30), NoticeBox.px(c, 24));
        b.setBackground(NoticeBox.panel(c, 24, 0xF50B1C17));
        line = NoticeBox.text(c, "", "Thmanyah-Medium", 26, 0xFFFFFFFF);
        b.addView(line);
        track = new FrameLayout(c);
        track.setBackground(NoticeBox.panel(c, 4, 0x1FFFFFFF));
        fill = new View(c);
        fill.setBackground(NoticeBox.panel(c, 4, NoticeBox.GOLD));
        track.addView(fill, new FrameLayout.LayoutParams(0, -1, Gravity.RIGHT));   // fills from the right, as Arabic reads
        LinearLayout.LayoutParams tp = new LinearLayout.LayoutParams(NoticeBox.px(c, 780), NoticeBox.px(c, 8));
        tp.topMargin = NoticeBox.px(c, 16);
        b.addView(track, tp);
        WindowManager.LayoutParams lp = NoticeBox.window(WindowManager.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM | Gravity.CENTER_HORIZONTAL, false);
        lp.y = NoticeBox.px(c, 80);
        try { ((WindowManager) c.getSystemService(Context.WINDOW_SERVICE)).addView(b, lp); box = b; } catch (Exception ignored) { }
    }
}

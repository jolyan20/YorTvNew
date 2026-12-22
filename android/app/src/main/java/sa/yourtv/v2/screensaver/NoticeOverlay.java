package sa.yourtv.v2.screensaver;

import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.View;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.Calendar;
import java.util.HashSet;
import java.util.Set;

/**
 * The phone's message, a reminder at its time and a task when it falls due, over whatever is on the TV (YouTube,
 * a channel, another app). Not while the household's screen is up: it shows them itself, and asks this TV for its
 * settings every 10 seconds (/api/public), which is how this knows. Needs «العرض فوق التطبيقات» (the settings
 * screen opens it where the TV offers it).
 */
final class NoticeOverlay {
    private static final long TICK_MS = 15_000, SHOW_MS = 45_000, MESSAGE_MAX_MS = 5 * 60_000;
    private static final String HINT = "زر الرجوع أو OK يخفيه";
    static volatile long screenSeen = 0;   // ControlServer: the screen page asked for its settings

    private final Context c;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Set<String> shown = new HashSet<>();
    private View box;
    private String boxKey = "";
    private long boxUntil = 0;
    private Runnable onHide;   // the adhan's notice gives the sound back when it goes

    NoticeOverlay(Context c) { this.c = c.getApplicationContext(); }

    private final Runnable tick = new Runnable() {
        public void run() {
            try { look(); } catch (Exception ignored) { }
            handler.postDelayed(this, TICK_MS);
        }
    };

    void start() { handler.postDelayed(tick, 20_000); }

    void stop() { handler.removeCallbacks(tick); hide(); }

    /** the adhan while an app plays (AdhanWatch): the notice, and `back` when it is hidden or its time is up */
    void adhan(String prayer, long until, Runnable back) {
        handler.post(() -> { show("adhan" + prayer + until, R.drawable.nt_dome, NoticeBox.GOLD, "الأذان", "", "حان وقت صلاة " + prayer, "خفّضنا صوت التطبيق ويرجع بعد الأذان", "", until); onHide = back; });
    }

    /** a test from the computer or the phone: a notice, now */
    void test() { handler.post(() -> show("test", R.drawable.nt_bell, NoticeBox.PURPLE, "تنبيه", "", "هذا تنبيه فوق التطبيقات (اختبار)", HINT, "", System.currentTimeMillis() + 20_000)); }

    private void look() throws Exception {
        long now = System.currentTimeMillis();
        if (box != null && now > boxUntil) hide();
        if (now - screenSeen < 25_000) { hide(); return; }   // the screen is up and shows them itself
        JSONObject st = ControlStore.state(c);

        JSONObject m = st.optJSONObject("message");
        if (m != null && !m.optString("text").isEmpty()) {
            long at = m.optLong("at"), until = Math.min(m.optLong("until", at + MESSAGE_MAX_MS), now + MESSAGE_MAX_MS);
            String key = "m" + at;
            if (until > now && !shown.contains(key)) {
                Calendar k = Calendar.getInstance();
                k.setTimeInMillis(at);
                message(key, m, time12(k.get(Calendar.HOUR_OF_DAY) * 60 + k.get(Calendar.MINUTE)), until);
                if (!"off".equals(m.optString("sound"))) beep("urgent".equals(m.optString("style")));
                return;
            }
        }

        Calendar cal = Calendar.getInstance();
        int mins = cal.get(Calendar.HOUR_OF_DAY) * 60 + cal.get(Calendar.MINUTE), wd = cal.get(Calendar.DAY_OF_WEEK) - 1;
        String today = String.format(java.util.Locale.US, "%04d-%02d-%02d", cal.get(Calendar.YEAR), cal.get(Calendar.MONTH) + 1, cal.get(Calendar.DAY_OF_MONTH));
        JSONArray rems = st.optJSONArray("reminders");
        for (int i = 0; rems != null && i < rems.length(); i++) {
            JSONObject r = rems.optJSONObject(i);
            if (r == null || today.equals(r.optString("doneOn")) || !hasDay(r.optJSONArray("days"), wd)) continue;
            String[] hm = r.optString("time", "").split(":");
            if (hm.length < 2) continue;
            int at = Integer.parseInt(hm[0].trim()) * 60 + Integer.parseInt(hm[1].trim());
            String key = "r" + r.optString("id") + today;
            if (mins >= at && mins < at + 3 && !shown.contains(key)) {
                show(key, R.drawable.nt_time, NoticeBox.PURPLE, "تذكير", time12(at), r.optString("text"), HINT, "", now + SHOW_MS);
                beep(false);
                return;
            }
        }
        JSONArray tasks = st.optJSONArray("tasks");
        for (int i = 0; tasks != null && i < tasks.length(); i++) {
            JSONObject t = tasks.optJSONObject(i);
            if (t == null || t.optBoolean("done") || t.optString("due").isEmpty()) continue;
            long due = parse(t.optString("due"));
            String key = "t" + t.optString("id") + due;
            if (due > 0 && now >= due - 60_000 && now < due + 3 * 60_000 && !shown.contains(key)) {
                show(key, R.drawable.nt_check, NoticeBox.PURPLE, "حان وقت المهمة", "", t.optString("text"), HINT, "", now + SHOW_MS);
                return;
            }
        }
    }

    /** the phone's message, by its kind (as MSG_TYPES on the screen) */
    private void message(String key, JSONObject m, String when, long until) {
        int icon = R.drawable.nt_mail, color = NoticeBox.GOLD;
        String title = "رسالة";
        switch (m.optString("style")) {
            case "alert": icon = R.drawable.nt_bell; color = NoticeBox.PURPLE; title = "تنبيه"; break;
            case "welcome": icon = R.drawable.nt_house; color = NoticeBox.GREEN; title = "ترحيب"; break;
            case "urgent": icon = R.drawable.nt_warn; color = NoticeBox.RED; title = "تحذير"; break;
            case "reminder": icon = R.drawable.nt_time; color = NoticeBox.PURPLE; title = "تذكير"; break;
            case "congrats": icon = R.drawable.nt_spark; title = "تهنئة"; break;
            case "announcement": icon = R.drawable.nt_horn; color = NoticeBox.BLUE; title = "إعلان"; break;
            case "thanks": icon = R.drawable.nt_heart; color = NoticeBox.PINK; title = "شكر وتقدير"; break;
            default: break;
        }
        show(key, icon, color, title, when, m.optString("text"), "المرسل: " + m.optString("sender", "النظام"), "زر الرجوع أو OK يخفيها", until);
    }

    private void show(String key, int icon, int color, String title, String end, String text, String foot, String footEnd, long until) {
        if (!NoticeBox.allowed(c)) return;
        shown.add(key);
        if (key.equals(boxKey) && box != null) { boxUntil = until; return; }
        hide();
        boolean big = key.startsWith("m");   // the phone's message, wide at the top; the rest small in the corner: the app is still seen
        final View b = NoticeBox.show(c, big, Gravity.TOP | (big ? Gravity.CENTER_HORIZONTAL : Gravity.RIGHT), icon, color, title, end,
            text, foot, footEnd, System.currentTimeMillis(), until, this::hide);
        if (b == null) return;
        box = b; boxKey = key; boxUntil = until;
        handler.postDelayed(() -> { if (box == b && System.currentTimeMillis() >= boxUntil) hide(); }, Math.max(1000, until - System.currentTimeMillis()));
    }

    /** a short tone with the notice (three for a warning), on the notification stream */
    private void beep(boolean urgent) {
        try {
            final android.media.ToneGenerator t = new android.media.ToneGenerator(android.media.AudioManager.STREAM_NOTIFICATION, 70);
            t.startTone(urgent ? android.media.ToneGenerator.TONE_PROP_BEEP2 : android.media.ToneGenerator.TONE_PROP_ACK, urgent ? 900 : 400);
            handler.postDelayed(t::release, 1500);
        } catch (Exception ignored) { }
    }

    private void hide() {
        if (box == null) return;
        NoticeBox.remove(c, box);
        box = null; boxKey = "";
        Runnable r = onHide; onHide = null;
        if (r != null) r.run();
    }

    private static boolean hasDay(JSONArray days, int wd) {
        for (int i = 0; days != null && i < days.length(); i++) if (days.optInt(i, -1) == wd) return true;
        return false;
    }

    /** the phone page writes a task's time as 2026-10-25T14:30 (this TV's time) or as ISO with Z */
    private static long parse(String s) {
        try {
            if (s.endsWith("Z") || s.matches(".*[+-]\\d\\d:\\d\\d$")) {
                java.text.SimpleDateFormat f = new java.text.SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss", java.util.Locale.US);
                f.setTimeZone(java.util.TimeZone.getTimeZone("UTC"));
                return f.parse(s.substring(0, 19)).getTime();
            }
            return new java.text.SimpleDateFormat("yyyy-MM-dd'T'HH:mm", java.util.Locale.US).parse(s.substring(0, 16)).getTime();
        } catch (Exception e) {
            return 0;
        }
    }

    private static String time12(int mins) {
        int h = mins / 60, m = mins % 60, h12 = h % 12 == 0 ? 12 : h % 12;
        String x = h12 + ":" + (m < 10 ? "0" : "") + m;
        StringBuilder out = new StringBuilder();
        for (char ch : x.toCharArray()) out.append(ch);   // Western digits, as on the screen
        return "⁦" + out + "⁩ " + (h < 12 ? "ص" : "م");
    }
}

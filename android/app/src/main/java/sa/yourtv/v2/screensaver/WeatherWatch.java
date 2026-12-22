package sa.yourtv.v2.screensaver;

import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.View;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * Dangerous weather, over whatever is on the TV: every 30 minutes the National Center for Meteorology's early
 * warnings for this city (www.ncm.gov.sa, its governorate by name or the nearest within 40 km, as on the screen);
 * an orange or red one shows a quiet notice for 25 seconds in the corner, once per warning. The Center's word only:
 * no guesses from the forecast when it does not answer. No sound; Back or OK on the remote hides it.
 */
final class WeatherWatch {
    private final Context c;
    private final Handler handler = new Handler(Looper.getMainLooper());

    WeatherWatch(Context c) { this.c = c.getApplicationContext(); }

    final Runnable check = new Runnable() {
        public void run() {
            new Thread(WeatherWatch.this::look).start();
            handler.postDelayed(this, 30 * 60_000);
        }
    };

    void start() { handler.postDelayed(check, 90_000); }

    void stop() { handler.removeCallbacks(check); }

    /** a test from the computer: the notice, now */
    void test() { handler.post(() -> show("غبار كثيف (اختبار)", 3, System.currentTimeMillis() + 3600_000L)); }

    private void look() {
        try { ncm(new Prefs(c).city()); } catch (Exception ignored) { }   // offline: next time
    }

    /** the Center's warnings for this city: shows each orange or red one in force once; false when it did not answer */
    private boolean ncm(String[] city) {
        try {
            java.text.SimpleDateFormat day = new java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.US);
            day.setTimeZone(java.util.TimeZone.getTimeZone("Asia/Riyadh"));
            long nowMs = System.currentTimeMillis();
            String body = new JSONObject().put("from_date", day.format(new java.util.Date(nowMs)))
                .put("to_date", day.format(new java.util.Date(nowMs + 2 * 86400000L))).put("lang", "ar").toString();
            JSONObject j = new JSONObject(post("https://www.ncm.gov.sa/manned-alerts", body));
            if (!j.optBoolean("success")) return false;
            org.json.JSONArray a = j.optJSONArray("data");
            String name = city[0].split("\\s+[-–]\\s+|،")[0].trim();
            double lat = Double.parseDouble(city[1]), lon = Double.parseDouble(city[2]);
            java.text.SimpleDateFormat t = new java.text.SimpleDateFormat("yyyy-MM-dd HH:mm:ss", java.util.Locale.US);
            t.setTimeZone(java.util.TimeZone.getTimeZone("Asia/Riyadh"));
            String shown = ControlStore.prefs(c).getString("ncmShown", "");
            for (int i = 0; a != null && i < a.length(); i++) {
                JSONObject x = a.getJSONObject(i);
                String color = x.optJSONObject("alert_type") == null ? "" : x.getJSONObject("alert_type").optString("color");
                int level = "red".equals(color) ? 3 : "orange".equals(color) ? 2 : 1;
                long from = t.parse(x.optString("fromDate")).getTime(), to = t.parse(x.optString("toDate")).getTime();
                if (level < 2 || to < nowMs || from > nowMs || !here(x.optJSONArray("governorates"), name, lat, lon)) continue;
                String id = "," + x.optString("id") + ",";
                if (shown.contains(id)) continue;
                shown = (shown.length() > 400 ? shown.substring(shown.length() - 200) : shown) + id;
                ControlStore.prefs(c).edit().putString("ncmShown", shown).apply();
                final String what = x.optJSONObject("alert_status") == null ? "" : x.getJSONObject("alert_status").optString("ar");
                final int lvl = level;
                handler.post(() -> show(what, lvl, to));
                break;   // one at a time; the next look shows the next
            }
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    private static boolean here(org.json.JSONArray gs, String name, double lat, double lon) {
        for (int i = 0; gs != null && i < gs.length(); i++) {
            JSONObject g = gs.optJSONObject(i);
            if (g == null) continue;
            if (name.equals(g.optString("name_ar"))) return true;
            double glat = g.optDouble("latitude", 0), glon = g.optDouble("longitude", 0), r = Math.PI / 180;
            double x = (glon - lon) * r * Math.cos((glat + lat) / 2 * r), y = (glat - lat) * r;
            if (glat != 0 && Math.hypot(x, y) * 6371 <= 40) return true;
        }
        return false;
    }

    private static String time(long ms) {
        java.util.Calendar k = java.util.Calendar.getInstance(java.util.TimeZone.getTimeZone("Asia/Riyadh"));
        k.setTimeInMillis(ms);
        int h = k.get(java.util.Calendar.HOUR_OF_DAY), m = k.get(java.util.Calendar.MINUTE);
        return (h % 12 == 0 ? 12 : h % 12) + ":" + (m < 10 ? "0" : "") + m + " " + (h < 12 ? "ص" : "م");
    }

    private void show(String what, int level, long to) {
        final View[] b = new View[1];
        Runnable gone = () -> { NoticeBox.remove(c, b[0]); b[0] = null; };
        b[0] = NoticeBox.show(c, false, Gravity.BOTTOM | Gravity.RIGHT, R.drawable.nt_warn, level >= 3 ? NoticeBox.RED : NoticeBox.ORANGE,   // the other notices use the top right corner
            "إنذار " + (level >= 3 ? "أحمر" : "برتقالي"), "حتى " + time(to), what, "المركز الوطني للأرصاد", "", 0, 0, gone);
        if (b[0] != null) handler.postDelayed(gone, 25_000);
    }

    private static String post(String url, String json) throws Exception {
        HttpURLConnection con = (HttpURLConnection) new URL(url).openConnection();
        con.setConnectTimeout(10000);
        con.setReadTimeout(20000);
        con.setDoOutput(true);
        con.setRequestMethod("POST");
        con.setRequestProperty("Content-Type", "application/json");
        con.setRequestProperty("Accept", "application/json");
        try (java.io.OutputStream o = con.getOutputStream()) { o.write(json.getBytes("UTF-8")); }
        try (InputStream in = con.getInputStream()) {
            ByteArrayOutputStream b = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) > 0 && b.size() < 2_000_000) b.write(buf, 0, n);
            return b.toString("UTF-8");
        } finally {
            con.disconnect();
        }
    }
}

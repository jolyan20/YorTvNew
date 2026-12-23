package sa.yourtv.v2.screensaver;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONObject;

import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.NetworkInterface;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Collections;
import java.util.Iterator;

/**
 * What the household sets from the phone page, kept on this TV only (never uploaded): a message, tasks,
 * reminders, family occasions, the sleep hours and whether the Quran window is on. One JSON value per
 * section, in the app's own preferences.
 *
 * Access: a 6-digit PIN made on this TV and shown in its settings. Entering it gives the phone a random
 * session key (32 bytes, valid 30 days); the PIN itself is never stored on the phone. Changing the PIN
 * from the TV's settings makes a new one and cancels every session key. The household can choose a password of its
 * own on the phone page (Password): it takes the PIN's place on all its TVs, until it is dropped from a TV's settings.
 */
final class ControlStore {
    static final int PORT = 8766;
    static final String[] SECTIONS = {"message", "tasks", "reminders", "family", "sleep", "display", "series", "bedtime", "game", "wird", "picks", "screens", "guest", "alarm", "tmdb", "menu"};
    static final String KEY_QURAN = "quran";
    private static final String FILE = "control";
    private static final long SESSION_MS = 30L * 24 * 3600 * 1000;
    private static final SecureRandom RANDOM = new SecureRandom();

    private ControlStore() {}

    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences(FILE, Context.MODE_PRIVATE);
    }

    static synchronized String pin(Context c) {
        SharedPreferences p = prefs(c);
        String pin = p.getString("pin", null);
        if (pin == null || pin.length() != 6) prefs(c).edit().putString("pin", pin = randomPin()).putString("sessions", "{}").apply();   // older builds had 4 digits
        return pin;
    }

    private static String randomPin() { return String.format(java.util.Locale.US, "%06d", RANDOM.nextInt(1_000_000)); }

    /** a new PIN, in place of the household's own password too; every phone has to enter it again */
    static synchronized void resetPin(Context c) {
        if (ownPassword(c)) passwordFrom(c, "", later(c));
        else prefs(c).edit().putString("pin", randomPin()).putString("sessions", "{}").apply();
    }

    static boolean ownPassword(Context c) { return !prefs(c).getString("password", "").isEmpty(); }

    /** the household's own password, already cleaned and found fine (Password.problem): only its hash is kept */
    static void setPassword(Context c, String password) throws Exception {
        passwordFrom(c, Password.make(password), later(c));
    }

    /** now, and always after the last change, whatever this TV's clock said then */
    private static long later(Context c) { return Math.max(System.currentTimeMillis(), prefs(c).getLong("at:password", 0) + 1); }

    /** the kept form of the password (ControlSync), or "" when it was dropped and the PIN is back: whichever was changed last */
    static synchronized void passwordFrom(Context c, String kept, long at) {
        SharedPreferences p = prefs(c);
        if (at <= p.getLong("at:password", 0) || !(kept.isEmpty() || Password.wellFormed(kept))) return;
        SharedPreferences.Editor e = p.edit().putLong("at:password", at);
        if (!kept.equals(p.getString("password", ""))) e.putString("password", kept).putString("sessions", "{}").putString("pin", randomPin());
        e.apply();
    }

    /** the password when the household chose one, else the PIN; compared in constant time, so the time says nothing */
    static boolean pinMatches(Context c, String given) {
        given = Password.clean(given);
        if (ownPassword(c)) return Password.matches(prefs(c).getString("password", ""), given);
        return MessageDigest.isEqual(pin(c).getBytes(), given.getBytes());
    }

    static synchronized String newSession(Context c) {
        String key = random(32);
        try {
            JSONObject s = sessions(c);
            s.put(hash(key), System.currentTimeMillis() + SESSION_MS);
            prefs(c).edit().putString("sessions", s.toString()).apply();
        } catch (Exception ignored) { }
        return key;
    }

    static synchronized boolean sessionValid(Context c, String key) {
        if (key == null || key.length() != 64) return false;
        try {
            JSONObject s = sessions(c);
            long now = System.currentTimeMillis();
            boolean changed = false;
            for (Iterator<String> it = s.keys(); it.hasNext(); ) {   // drop the expired ones
                String k = it.next();
                if (s.optLong(k) < now) { it.remove(); changed = true; }
            }
            if (changed) prefs(c).edit().putString("sessions", s.toString()).apply();
            return s.optLong(hash(key)) > now;
        } catch (Exception e) {
            return false;
        }
    }

    static synchronized void endSession(Context c, String key) {
        try {
            JSONObject s = sessions(c);
            s.remove(hash(key));
            prefs(c).edit().putString("sessions", s.toString()).apply();
        } catch (Exception ignored) { }
    }

    private static JSONObject sessions(Context c) throws Exception {
        return new JSONObject(prefs(c).getString("sessions", "{}"));
    }

    /** only a hash of each session key is kept on the TV */
    private static String hash(String key) throws Exception {
        return hex(MessageDigest.getInstance("SHA-256").digest(key.getBytes("UTF-8")));
    }

    private static String hex(byte[] b) {
        StringBuilder sb = new StringBuilder();
        for (byte x : b) sb.append(String.format("%02x", x));
        return sb.toString();
    }

    private static String random(int bytes) {
        byte[] b = new byte[bytes];
        RANDOM.nextBytes(b);
        return hex(b);
    }

    /** the screen page's own key, made on this TV and given only in the page's address (Prefs.fragment; the home app has
     *  it through ConfigProvider). Being on this TV is not enough to be answered: any other app here, or a web page open
     *  in one, reaches 127.0.0.1 too and would read the household's data */
    static synchronized String pageKey(Context c) {
        String k = prefs(c).getString("pageKey", "");
        if (k.length() != 32) prefs(c).edit().putString("pageKey", k = random(16)).apply();
        return k;
    }

    static boolean pageKeyMatches(Context c, String given) {
        return MessageDigest.isEqual(pageKey(c).getBytes(), given.getBytes());
    }

    static JSONObject state(Context c) {
        SharedPreferences p = prefs(c);
        JSONObject o = new JSONObject();
        try {
            for (String s : SECTIONS) {
                String v = p.getString(s, null);
                if (v != null) o.put(s, new JSONObject("{\"v\":" + v + "}").get("v"));
            }
            o.put(KEY_QURAN, quran(c));
            o.put("quranUp", QuranWindow.playing());   // on the screen now, not only turned on
            o.put("quranBy", QuranWindow.by());        // «live»: from the broadcaster, «youtube»: the stand-in
            o.put("quranCard", quran(c) && p.contains("quranBox"));   // it covers the cards
            o.put("gameAsk", p.getLong("gameAsk", 0));   // the PlayStation was locked and someone asked
            o.put("gameUsed", p.getString("gameUsed", ""));
            try { o.put("selftest", new JSONObject(p.getString("selftest", "{}"))); } catch (Exception ignored) { }   // today's minutes on the PlayStation: "date:seconds"
            o.put("files", Uploads.list(c));   // the household's own files: the adhan, birthday photos
            o.put("adhanDefault", Uploads.given(c) != null);   // none of its own: the project's adhan plays
            o.put("ownPassword", ownPassword(c));   // chosen by the household, or the TV's own PIN
            o.put("me", me(c));                // which TV this is: items and settings can be for one TV only
            o.put("tvs", tvs(c));
            // can this TV draw over other apps (game time, notices over the PlayStation or YouTube)?
            o.put("overlay", android.os.Build.VERSION.SDK_INT < 23 || android.provider.Settings.canDrawOverlays(c));
        } catch (Exception ignored) { }
        return o;
    }

    /** this TV's id and name (set from the computer: SaverReceiver SYNC --es id --es name) */
    static JSONObject me(Context c) throws Exception {
        SharedPreferences p = prefs(c);
        String id = p.getString("tvId", "");
        return new JSONObject().put("id", id).put("name", p.getString("tvName", id)).put("vpn", tailscale(c));
    }

    /** where another TV of the household last answered (ControlSync), or null */
    static String tvHost(Context c, String id) {
        try {
            JSONObject t = new JSONObject(prefs(c).getString("tvsKnown", "{}")).optJSONObject(id);
            String h = t == null ? "" : t.optString("host");
            return h.matches("[0-9.]{7,15}") ? h : null;
        } catch (Exception e) {
            return null;
        }
    }

    /** the screen options for this TV: the shared ones with this TV's own over them (display.perTv[id]) */
    static JSONObject display(Context c) {
        try {
            JSONObject d = new JSONObject(prefs(c).getString("display", "{}")), own = d.optJSONObject("perTv");
            own = own == null ? null : own.optJSONObject(me(c).optString("id"));
            if (own != null) for (Iterator<String> it = own.keys(); it.hasNext(); ) { String k = it.next(); d.put(k, own.get(k)); }
            return d;
        } catch (Exception e) {
            return new JSONObject();
        }
    }

    /** the household's TVs: this one, then the others as they last answered (ControlSync) */
    static org.json.JSONArray tvs(Context c) throws Exception {
        org.json.JSONArray out = new org.json.JSONArray();
        JSONObject mine = me(c);
        if (!mine.optString("id").isEmpty()) out.put(mine);
        JSONObject known = new JSONObject(prefs(c).getString("tvsKnown", "{}"));
        for (Iterator<String> it = known.keys(); it.hasNext(); ) {
            String id = it.next();
            if (!id.equals(mine.optString("id"))) out.put(new JSONObject().put("id", id).put("name", known.getJSONObject(id).optString("name", id)));
        }
        return out;
    }

    /** remember another TV of the household by what it says it is */
    static synchronized void knowTv(Context c, JSONObject tv, String host) {
        try {
            String id = tv.optString("id");
            if (!id.matches("[a-z0-9-]{1,20}")) return;
            JSONObject known = new JSONObject(prefs(c).getString("tvsKnown", "{}"));
            known.put(id, new JSONObject().put("name", tv.optString("name", id)).put("host", host).put("vpn", tv.optInt("vpn")).put("at", System.currentTimeMillis()));
            prefs(c).edit().putString("tvsKnown", known.toString()).apply();
        } catch (Exception ignored) { }
    }

    /** value is the section's JSON text, already parsed once by the caller */
    static void save(Context c, String section, String json) {
        prefs(c).edit().putString(section, json).putLong("at:" + section, System.currentTimeMillis()).apply();
    }

    /** a newer copy from another TV of the household (ControlSync), with the time it was changed there */
    static void saveFrom(Context c, String section, String json, long at) {
        prefs(c).edit().putString(section, json).putLong("at:" + section, at).apply();
    }

    static void setQuran(Context c, boolean on) {
        setQuran(c, on, ClockSync.now());
    }

    /** on or off from a household moment (ClockSync): every TV's window follows at that same moment */
    static void setQuran(Context c, boolean on, long at) {
        prefs(c).edit().remove("quranBox").remove("quranUntil").putLong("quranAt", at).putBoolean(KEY_QURAN, on).apply();
    }

    /** the Haram's broadcast by itself (Friday, Taraweeh): in the cards' place, which the screen page gives as shares of
     *  the screen («left,top,width,height»); null: the size and place chosen on the phone page. It ends at `until`
     *  (household ms) even if no page is open then to end it */
    static void setQuranCard(Context c, boolean on, String box, long until) {
        if (!on || box == null) { setQuran(c, on); return; }
        prefs(c).edit().putString("quranBox", box).putLong("quranUntil", until).putLong("quranAt", ClockSync.now()).putBoolean(KEY_QURAN, true).apply();
    }

    static boolean quran(Context c) {
        long until = prefs(c).getLong("quranUntil", 0);
        return prefs(c).getBoolean(KEY_QURAN, false) && (until == 0 || ClockSync.now() < until);
    }

    /** the home network and Tailscale's private range (100.64.0.0/10) only */
    static boolean allowed(InetAddress a) {
        if (a.isLoopbackAddress() || a.isSiteLocalAddress() || a.isLinkLocalAddress()) return true;
        byte[] b = a.getAddress();
        return b.length == 4 && (b[0] & 0xFF) == 100 && (b[1] & 0xC0) == 64;
    }

    /** this TV's addresses: the home network's, and Tailscale's if it is installed and on */
    static String address() {
        return addressWhere(false);
    }

    static String tailscaleAddress() {
        return addressWhere(true);
    }

    private static String addressWhere(boolean tailscale) {
        try {
            for (NetworkInterface n : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!n.isUp() || n.isLoopback()) continue;
                for (InetAddress a : Collections.list(n.getInetAddresses())) {
                    if (!(a instanceof Inet4Address)) continue;
                    byte[] b = a.getAddress();
                    boolean ts = (b[0] & 0xFF) == 100 && (b[1] & 0xC0) == 64;
                    if (tailscale ? ts : a.isSiteLocalAddress()) return a.getHostAddress();
                }
            }
        } catch (Exception ignored) { }
        return null;
    }

    /** Tailscale, which carries the phone page outside home: 0 not on this TV, 1 on it, 2 on it and kept awake (exempt
     *  from battery saving, so it still answers when the TV sleeps) */
    static int tailscale(Context c) {
        try { if (!c.getPackageManager().getApplicationInfo("com.tailscale.ipn", 0).enabled) return 0; } catch (Exception e) { return 0; }
        android.os.PowerManager pm = (android.os.PowerManager) c.getSystemService(Context.POWER_SERVICE);
        return android.os.Build.VERSION.SDK_INT >= 23 && pm != null && pm.isIgnoringBatteryOptimizations("com.tailscale.ipn") ? 2 : 1;
    }

    /** the one link for the phone, the same on every TV and the same at home and away (Tailscale carries the home network
     *  out, a subnet route on the TV that has it). It is the address of one TV, whose page controls them all: the TV that
     *  keeps Tailscale awake, else one that has it, else the first by name; another one takes over only when it has not
     *  answered for ten minutes. Off the home network it is Tailscale's own address, kept while it reconnects. */
    static String phoneUrl(Context c) {
        SharedPreferences p = prefs(c);
        String ts = tailscaleAddress(), home = address();
        if (ts != null) p.edit().putString("tailscale", ts).apply();
        else ts = p.getString("tailscale", null);
        String host = home != null ? home : ts;
        if (home != null) try {
            String id = p.getString("tvId", "");
            int vpn = tailscale(c);
            JSONObject known = new JSONObject(p.getString("tvsKnown", "{}"));
            for (Iterator<String> it = known.keys(); it.hasNext(); ) {
                String k = it.next(), h = tvHost(c, k);
                JSONObject t = known.getJSONObject(k);
                if (k.equals(id) || h == null || !InetAddress.getByName(h).isSiteLocalAddress()
                    || System.currentTimeMillis() - t.optLong("at") > 10 * 60_000) continue;
                int v = t.optInt("vpn");
                if (v != vpn ? v > vpn : k.compareTo(id) < 0) { host = h; id = k; vpn = v; }
            }
        } catch (Exception ignored) { }
        return host == null ? null : "http://" + host + ":" + PORT;
    }
}

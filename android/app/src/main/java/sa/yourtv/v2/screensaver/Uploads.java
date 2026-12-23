package sa.yourtv.v2.screensaver;

import android.content.Context;

import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;

/**
 * The household's own files, sent from the phone page and kept on this TV only (and its sister TV, ControlSync):
 * the adhan to play instead of the video ("adhan-main", "adhan-fajr"), and a photo for a family occasion
 * ("fam-<id>"). Names are checked; at most 12 MB each.
 */
final class Uploads {
    static final int MAX = 12_000_000;
    static final int VIDEO_MAX = 64_000_000;
    /** the project's adhan (docs/PHOTO-CREDITS.md), for a house that has sent none of its own */
    static final String GIVEN = "adhan-default";
    private static final String GIVEN_SHA = "459d803d24c04468c67b7f6ea612e0c39902f2267703c84f511aafbbd8881311";
    private static final Object GIVEN_LOCK = new Object();

    private Uploads() {}

    static boolean okName(String n) {
        return n != null && n.matches("adhan-main|adhan-fajr|adhan-video-main|adhan-video-fajr|(fam|kid)-[A-Za-z0-9]{2,20}");
    }

    private static File dir(Context c) {
        File d = new File(c.getFilesDir(), "uploads");
        if (!d.isDirectory()) d.mkdirs();
        return d;
    }

    static File file(Context c, String name) {
        return okName(name) ? new File(dir(c), name) : null;
    }

    /** the project's adhan where it is wanted and here, or null */
    static File given(Context c) {
        File f = new File(dir(c), GIVEN);
        return f.isFile() && !ownAdhan(c) ? f : null;
    }

    private static boolean ownAdhan(Context c) {
        for (String n : new String[]{"adhan-video-main", "adhan-main"}) if (new File(dir(c), n).length() > 0) return true;
        return false;
    }

    /** Downloads the project's adhan once (18 MB), and removes it where the house has its own or wants no adhan. Blocking. */
    static void fetchGiven(Context c) {
        synchronized (GIVEN_LOCK) {
            JSONObject d = ControlStore.display(c);
            File f = new File(dir(c), GIVEN), tmp = new File(dir(c), GIVEN + ".tmp");
            if (ownAdhan(c) || "off".equals(d.optString("adhanMode")) || !d.optBoolean("adhanSound", true)) { f.delete(); return; }
            if (f.isFile() || f.getParentFile().getUsableSpace() < 150_000_000L) return;
            HttpURLConnection con = null;
            try {
                con = (HttpURLConnection) new URL(PhotoCache.REPO + "assets/adhan/haram.webm").openConnection();
                con.setConnectTimeout(15000);
                con.setReadTimeout(30000);
                if (con.getResponseCode() != HttpURLConnection.HTTP_OK) return;
                MessageDigest sha = MessageDigest.getInstance("SHA-256");
                try (InputStream in = con.getInputStream(); FileOutputStream out = new FileOutputStream(tmp)) {
                    byte[] buf = new byte[65536];
                    long all = 0;
                    for (int n; (n = in.read(buf)) > 0 && (all += n) <= VIDEO_MAX; ) { out.write(buf, 0, n); sha.update(buf, 0, n); }
                }
                StringBuilder hex = new StringBuilder();
                for (byte x : sha.digest()) hex.append(String.format("%02x", x));
                if (GIVEN_SHA.contentEquals(hex) && tmp.renameTo(f)) ControlServer.rev++;   // the screen page sees it within a second
            } catch (Exception ignored) {   // offline: the next update tries again
            } finally {
                if (con != null) con.disconnect();
                tmp.delete();
            }
        }
    }

    static synchronized void save(Context c, String name, byte[] data, long at, String type) throws Exception {
        File f = file(c, name), tmp = new File(dir(c), name + ".tmp");
        try (FileOutputStream out = new FileOutputStream(tmp)) { out.write(data); }
        if (!tmp.renameTo(f)) throw new Exception("save");
        stamp(c, name, data.length, at, type);
    }

    static synchronized void saveStream(Context c, String name, java.io.InputStream in, int size, long at, String type) throws Exception {
        if (!okName(name)) throw new Exception("name");
        File f = file(c, name), tmp = new File(dir(c), name + ".tmp");
        try {
            try (FileOutputStream out = new FileOutputStream(tmp)) {
                byte[] buffer = new byte[65536]; int left = size;
                while (left > 0) {
                    int n = in.read(buffer, 0, Math.min(left, buffer.length));
                    if (n < 0) throw new java.io.EOFException("Incomplete upload");
                    out.write(buffer, 0, n); left -= n;
                }
                out.getFD().sync();
            }
            if (!tmp.renameTo(f)) throw new Exception("save");
            stamp(c, name, size, at, type);
        } finally { if (tmp.exists()) tmp.delete(); }
    }

    static synchronized void delete(Context c, String name, long at) {
        File f = file(c, name);
        if (f != null) f.delete();
        stamp(c, name, -1, at, "");   // kept as "deleted", so the other TV deletes it too
    }

    private static void stamp(Context c, String name, long size, long at, String type) {
        try {
            JSONObject o = new JSONObject(ControlStore.prefs(c).getString("uploads", "{}"));
            o.put(name, new JSONObject().put("size", size).put("at", at).put("type", type));
            ControlStore.prefs(c).edit().putString("uploads", o.toString()).apply();
        } catch (Exception ignored) { }
    }

    /** name -> {size (-1 = deleted), at} */
    static JSONObject list(Context c) {
        try { return new JSONObject(ControlStore.prefs(c).getString("uploads", "{}")); } catch (Exception e) { return new JSONObject(); }
    }

    static String type(Context c, String name) {
        if (GIVEN.equals(name)) return "video/webm";
        JSONObject f = list(c).optJSONObject(name);
        String t = f == null ? "" : f.optString("type");
        return t.matches("(audio|image|video)/[a-z0-9.+-]{2,30}") ? t : name.startsWith("fam-") ? "image/jpeg" : name.startsWith("adhan-video-") ? "video/mp4" : "audio/mpeg";
    }
}

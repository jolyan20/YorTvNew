package sa.yourtv.v2.screensaver;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * The Quran channel's own broadcast from the Haram, as the Saudi Broadcasting Authority's «الأولى» gives it to any
 * guest: no advertisements and no YouTube. Its address is a new one for every opening, good for a day, so the
 * player asks this TV's own server (/live.m3u8) and this class keeps the address behind it fresh.
 */
final class LiveSource {
    private static final String ASK = "https://aloula.faulio.com/api/v1.1/channels/7/player";
    private static final int OPENING_MS = 15_000;

    private static String address, kept;
    private static long keptAt;
    private static boolean opening;

    private LiveSource() {}

    /** a new start: until opened() every request gets this same list, so the piece the player starts with is known.
     *  Its time of filming, or 0. Blocking. */
    static synchronized long open() throws Exception {
        kept = fetch();
        keptAt = now();
        opening = true;
        return LiveList.filmed(kept);
    }

    static synchronized void opened() { opening = false; }

    /** the latest pieces, for the player */
    static synchronized String list() throws Exception {
        if (kept != null && now() - keptAt < (opening ? OPENING_MS : 1500)) return kept;
        kept = fetch();
        keptAt = now();
        return kept;
    }

    private static long now() { return android.os.SystemClock.elapsedRealtime(); }

    private static String fetch() throws Exception {
        for (int i = 0; ; i++) {
            try {
                if (address == null) address = find();
                return LiveList.whole(get(address)[0], address);
            } catch (Exception e) {   // the address is over (a day), or was given in its last second: a new one
                address = null;
                if (i == 2) throw e;
            }
        }
    }

    private static String find() throws Exception {
        String all = new JSONObject(get(ASK)[0]).getJSONObject("streams").getString("hls").replace("playlist_dvr.m3u8", "playlist.m3u8");
        String[] got = get(all);
        String one = LiveList.pick(got[0], got[1]);
        if (one == null) throw new Exception("no quality");
        return one;
    }

    /** {the text, where it came from in the end} */
    private static String[] get(String url) throws Exception {
        HttpURLConnection con = (HttpURLConnection) new URL(url).openConnection();
        con.setConnectTimeout(6000);
        con.setReadTimeout(8000);
        con.setUseCaches(false);
        try (InputStream in = con.getInputStream()) {
            ByteArrayOutputStream b = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) > 0 && b.size() < 500_000) b.write(buf, 0, n);
            return new String[]{b.toString("UTF-8"), con.getURL().toString()};
        } finally {
            con.disconnect();
        }
    }
}

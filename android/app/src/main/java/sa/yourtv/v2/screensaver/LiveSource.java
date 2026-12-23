package sa.yourtv.v2.screensaver;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * The Quran channel's own broadcast from the Haram, as the Saudi Broadcasting Authority's «الأولى» gives it to any
 * guest: no advertisements and no YouTube. Its address is good for a day, and only for the player that asked for it
 * (the pieces are refused to any other User-Agent). So the player asks this TV's own server (/live.m3u8), and this
 * class asks the broadcaster under the player's own name and keeps the address behind it fresh.
 */
final class LiveSource {
    private static final String ASK = "https://aloula.faulio.com/api/v1.1/channels/7/player";
    private static final int OPENING_MS = 15_000, MOST = 500_000;

    /** how Android's player names itself; list() learns the name where this TV's player has another */
    private static String agent = "stagefright/1.2 (Linux;Android " + android.os.Build.VERSION.RELEASE + ")";
    private static String address, kept;
    private static long keptAt;
    private static boolean opening;

    private LiveSource() {}

    /** a new start, with its first piece asked for too: a list alone does not show that the broadcast can be had. Until
     *  opened() every request gets this same list, so the piece the player starts with is known. Blocking. */
    static synchronized void open() throws Exception {
        kept = fetch();
        keptAt = now();
        opening = true;
        try { get(LiveList.first(kept), 1000); } catch (Exception e) { address = null; throw e; }
    }

    /** the player has its first piece: when that was filmed, or 0 */
    static synchronized long opened() {
        opening = false;
        return kept == null ? 0 : LiveList.filmed(kept);
    }

    /** the latest pieces, for the player that names itself so */
    static synchronized String list(String player) throws Exception {
        if (!player.isEmpty() && !player.equals(agent)) { agent = player; address = null; kept = null; }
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
                return LiveList.whole(get(address, MOST)[0], address);
            } catch (Exception e) {   // the address is over (a day), or was given in its last second: a new one
                address = null;
                if (i == 2) throw e;
            }
        }
    }

    private static String find() throws Exception {
        String all = new JSONObject(get(ASK, MOST)[0]).getJSONObject("streams").getString("hls").replace("playlist_dvr.m3u8", "playlist.m3u8");
        String[] got = get(all, MOST);
        String one = LiveList.pick(got[0], got[1]);
        if (one == null) throw new Exception("no quality");
        return one;
    }

    /** {the text, `most` bytes of it or a little more, where it came from in the end} */
    private static String[] get(String url, int most) throws Exception {
        HttpURLConnection con = (HttpURLConnection) new URL(url).openConnection();
        con.setConnectTimeout(6000);
        con.setReadTimeout(8000);
        con.setUseCaches(false);
        con.setRequestProperty("User-Agent", agent);
        try (InputStream in = con.getInputStream()) {
            ByteArrayOutputStream b = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) > 0 && b.size() < most) b.write(buf, 0, n);
            return new String[]{b.toString("UTF-8"), con.getURL().toString()};
        } finally {
            con.disconnect();
        }
    }
}

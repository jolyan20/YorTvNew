package sa.yourtv.v2.screensaver;

import java.net.URL;
import java.text.SimpleDateFormat;
import java.util.Locale;
import java.util.TimeZone;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** The broadcaster's lists (HLS): which quality, and when its first piece was filmed. Plain Java, so
 *  tests/LiveListTest.java runs it as it is. */
final class LiveList {
    private LiveList() {}

    /** the sharpest quality up to 480 lines (the window is a quarter to two fifths of the screen, and 1080 lines
     *  are 8 Mbit/s), else the smallest there is; null when the list names none */
    static String pick(String master, String base) throws Exception {
        String best = null;
        int bestLines = 0;
        String[] rows = master.split("\r?\n");
        for (int i = 0; i + 1 < rows.length; i++) {
            if (!rows[i].startsWith("#EXT-X-STREAM-INF")) continue;
            Matcher m = Pattern.compile("RESOLUTION=\\d+x(\\d+)").matcher(rows[i]);
            int lines = m.find() ? Integer.parseInt(m.group(1)) : 480;
            boolean better = best == null || (lines <= 480 ? bestLines > 480 || lines > bestLines : bestLines > 480 && lines < bestLines);
            if (better) { best = rows[i + 1].trim(); bestLines = lines; }
        }
        return best == null ? null : new URL(new URL(base), best).toString();
    }

    /** the list with whole addresses: this TV's own server hands it to the player */
    static String whole(String list, String base) throws Exception {
        if (!list.startsWith("#EXTM3U") || !list.contains("#EXTINF")) throw new Exception("not a list of pieces");
        StringBuilder out = new StringBuilder();
        URL from = new URL(base);
        for (String row : list.split("\r?\n")) {
            if (row.isEmpty()) continue;
            out.append(row.charAt(0) == '#' ? row : new URL(from, row).toString()).append('\n');
        }
        return out.toString();
    }

    /** the address of the first piece in a list from whole() */
    static String first(String list) throws Exception {
        for (String row : list.split("\n")) if (!row.isEmpty() && row.charAt(0) != '#') return row;
        throw new Exception("no pieces");
    }

    /** when the first piece in the list was filmed (ms), or 0 when it does not say */
    static long filmed(String list) {
        Matcher m = Pattern.compile("#EXT-X-PROGRAM-DATE-TIME:(\\d{4}-\\d\\d-\\d\\dT\\d\\d:\\d\\d:\\d\\d)(?:\\.(\\d{1,3})\\d*)?Z").matcher(list);
        if (!m.find()) return 0;
        try {
            SimpleDateFormat f = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss", Locale.US);
            f.setTimeZone(TimeZone.getTimeZone("UTC"));
            String ms = m.group(2) == null ? "0" : (m.group(2) + "00").substring(0, 3);
            return f.parse(m.group(1)).getTime() + Integer.parseInt(ms);
        } catch (Exception e) {
            return 0;
        }
    }
}

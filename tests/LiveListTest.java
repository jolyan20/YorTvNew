package sa.yourtv.v2.screensaver;

/** The broadcast's lists, read by the app's own LiveList:
 *  javac -d /tmp/live android/app/src/main/java/sa/yourtv/v2/screensaver/LiveList.java tests/LiveListTest.java
 *  java -cp /tmp/live sa.yourtv.v2.screensaver.LiveListTest */
final class LiveListTest {
    private static void same(Object got, Object want, String what) {
        if (!String.valueOf(got).equals(String.valueOf(want))) { System.out.println("FAIL " + what + ": " + got); System.exit(1); }
        System.out.println("PASS " + what);
    }

    private static String qualities(int... lines) {
        StringBuilder b = new StringBuilder("#EXTM3U\n#EXT-X-VERSION:3\n");
        for (int n : lines) b.append("#EXT-X-STREAM-INF:BANDWIDTH=1,RESOLUTION=").append(n * 16 / 9).append('x').append(n).append("\r\nq").append(n).append("/a%2f*~b=1/chunks.m3u8\n");
        return b.toString();
    }

    public static void main(String[] a) throws Exception {
        String base = "https://example.org/live/all.m3u8?x=1";
        same(LiveList.pick(qualities(1080, 480, 360), base), "https://example.org/live/q480/a%2f*~b=1/chunks.m3u8", "480 lines, not the heavy one, its address whole");
        same(LiveList.pick(qualities(360, 1080, 720), base), "https://example.org/live/q360/a%2f*~b=1/chunks.m3u8", "nothing at 480: the best below it");
        same(LiveList.pick(qualities(1080, 720), base), "https://example.org/live/q720/a%2f*~b=1/chunks.m3u8", "only sharper ones: the lightest");
        same(LiveList.pick("#EXTM3U\n", base), null, "no quality named");
        String list = "#EXTM3U\n#EXT-X-MEDIA-SEQUENCE:7\n#EXT-X-PROGRAM-DATE-TIME:2026-01-02T03:04:05.916Z\n#EXTINF:4,\nl_7.ts\n#EXT-X-PROGRAM-DATE-TIME:2026-01-02T03:04:09.916Z\n#EXTINF:4,\nl_8.ts\n";
        String whole = LiveList.whole(list, base);
        same(whole.contains("\nhttps://example.org/live/l_7.ts\n") && whole.endsWith("https://example.org/live/l_8.ts\n"), true, "every piece with its whole address");
        same(LiveList.first(whole), "https://example.org/live/l_7.ts", "the first piece, asked for before the player starts");
        same(LiveList.filmed(whole), 1767323045916L, "when the first piece was filmed");
        same(LiveList.filmed("#EXTM3U\n#EXTINF:4,\nx.ts\n"), 0, "a list that does not say when");
        boolean refused = false;
        try { LiveList.whole("<html>Access Denied</html>", base); } catch (Exception e) { refused = true; }
        same(refused, true, "an error page is not taken for a list");
    }
}

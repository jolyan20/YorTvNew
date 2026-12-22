package sa.yourtv.v2.screensaver;

import android.content.Context;
import android.webkit.WebResourceResponse;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Arrays;
import java.util.Comparator;

/**
 * Answers the page's fonts, photos, clock face and logos from the device instead of the network, so the screen opens at
 * once and works without the internet. All but the photos come from the app; the photos are downloaded once and the
 * newest few kept. The home app's page is answered from here too (ConfigProvider), so the TV keeps one copy.
 */
final class PhotoCache {
    static final String REPO = "https://raw.githubusercontent.com/jolyan20/YorTvNew/master/";
    private static final int KEEP = 12;

    private PhotoCache() {}

    /** null lets the WebView load the URL itself */
    static WebResourceResponse serve(Context c, String url) {
        if (!url.startsWith(REPO)) return null;
        String path = url.substring(REPO.length());
        try {
            InputStream in = path.matches("assets/fonts/[A-Za-z0-9_-]+\\.woff2")
                ? c.getAssets().open("fonts/" + path.substring(13, path.length() - 6) + ".otf")   // the same fonts the app's own texts use
                : open(c, path);
            if (in == null) return null;
            String type = path.endsWith(".woff2") ? "font/otf" : path.endsWith(".svg") ? "image/svg+xml" : "image/jpeg";
            // fonts are fetched with CORS, and the page's origin is file://
            return new WebResourceResponse(type, null, 200, "OK", java.util.Collections.singletonMap("Access-Control-Allow-Origin", "*"), in);
        } catch (Exception e) {
            return null;
        }
    }

    /** a photo, the clock's face or a logo, by its path in the repository; null when it is none of these */
    static InputStream open(Context c, String path) throws java.io.IOException {
        if (path.matches("assets/(watch|logos)/[a-z-]+\\.(jpg|svg)")) return c.getAssets().open(path.substring(7));
        if (!path.matches("photos/[A-Za-z0-9_-]+\\.jpg")) return null;
        try { return c.getAssets().open(path); } catch (java.io.FileNotFoundException ignored) { }   // the two inside the app
        File f = hosted(c, REPO + path, path.substring(7));
        return f == null ? null : new FileInputStream(f);
    }

    /** Runs on the WebView's network thread, so a blocking download is fine. */
    private static synchronized File hosted(Context c, String url, String name) throws java.io.IOException {
        File dir = new File(c.getFilesDir(), "photos");
        File f = new File(dir, name);
        if (f.isFile() && f.length() > 0) return f;
        if (!dir.isDirectory() && !dir.mkdirs()) return null;
        HttpURLConnection con = (HttpURLConnection) new URL(url).openConnection();
        con.setConnectTimeout(15000);
        con.setReadTimeout(30000);
        File tmp = new File(dir, name + ".tmp");
        try {
            if (con.getResponseCode() != HttpURLConnection.HTTP_OK) return null;
            InputStream in = con.getInputStream();
            FileOutputStream out = new FileOutputStream(tmp);
            try {
                byte[] buf = new byte[16384];
                int n;
                while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
            } finally {
                out.close();
                in.close();
            }
            if (!tmp.renameTo(f)) return null;
        } finally {
            con.disconnect();
            tmp.delete();
        }
        prune(dir);
        return f;
    }

    /** Keep the newest few; older sets are not shown again for months. */
    private static void prune(File dir) {
        File[] all = dir.listFiles((d, n) -> n.endsWith(".jpg"));
        if (all == null || all.length <= KEEP) return;
        Arrays.sort(all, new Comparator<File>() {
            @Override public int compare(File a, File b) { return Long.compare(b.lastModified(), a.lastModified()); }
        });
        for (int i = KEEP; i < all.length; i++) all[i].delete();
    }
}

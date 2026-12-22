package sa.yourtv.v2.screensaver;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;

/**
 * Read-only: hands the home app (same signing key, see READ_CONFIG in the manifest) what its page needs: the settings
 * as a URL fragment, content://…/page (the screen page as this app last updated it, Updater), and the photos, clock
 * face and logos this app keeps (PhotoCache).
 */
public class ConfigProvider extends ContentProvider {
    @Override public boolean onCreate() { return true; }

    @Override
    public Cursor query(Uri uri, String[] projection, String selection, String[] args, String sort) {
        ControlService.start(getContext());   // the home screen is opening: the phone page is up with it
        Prefs p = new Prefs(getContext());
        MatrixCursor c = new MatrixCursor(new String[] {"fragment", "home_panel"});
        c.addRow(new Object[] {p.fragment(), p.homePanel()});
        return c;
    }

    @Override
    public android.os.ParcelFileDescriptor openFile(Uri uri, String mode) throws java.io.FileNotFoundException {
        if (!"/page".equals(uri.getPath())) {
            java.io.InputStream in = null;
            try { in = PhotoCache.open(getContext(), uri.getPath().substring(1)); } catch (Exception ignored) { }
            if (in == null) throw new java.io.FileNotFoundException(uri.getPath());
            return openPipeHelper(uri, "image/*", null, in, (out, u, type, opts, from) -> {
                try (java.io.InputStream i = from; java.io.OutputStream o = new java.io.FileOutputStream(out.getFileDescriptor())) {
                    byte[] buf = new byte[65536];
                    int n;
                    while ((n = i.read(buf)) > 0) o.write(buf, 0, n);
                } catch (java.io.IOException ignored) { }   // the page went away before it was read whole
            });
        }
        java.io.File f = Updater.pageFile(getContext());
        if (!f.isFile()) throw new java.io.FileNotFoundException("page");
        // a page downloaded before this app was updated is older than the one the apps carry (as Prefs.dashboardUrl)
        long installed = 0;
        try { installed = getContext().getPackageManager().getPackageInfo(getContext().getPackageName(), 0).lastUpdateTime; }
        catch (Exception ignored) { }
        if (f.lastModified() <= installed) throw new java.io.FileNotFoundException("stale");
        return android.os.ParcelFileDescriptor.open(f, android.os.ParcelFileDescriptor.MODE_READ_ONLY);
    }

    /** the home screen's «القرآن»: the Makkah stream on or off on this TV, as OK does on the screensaver */
    @Override
    public android.os.Bundle call(String method, String arg, android.os.Bundle extras) {
        if (getContext().checkCallingOrSelfPermission("sa.yourtv.v2.screensaver.READ_CONFIG")
                != android.content.pm.PackageManager.PERMISSION_GRANTED) return null;
        android.os.Bundle out = new android.os.Bundle();
        if ("quran".equals(method) && "toggle".equals(arg)) {
            boolean on = !ControlStore.quran(getContext());
            QuranWindow.here(getContext(), on);   // this TV only
            if (on && !MainActivity.up) try {   // its window lives in the screen: open it to play there
                getContext().startActivity(new android.content.Intent(getContext(), MainActivity.class).addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK));
            } catch (Exception ignored) { }
        }
        out.putBoolean("on", ControlStore.quran(getContext()));
        return out;
    }

    @Override public String getType(Uri uri) { return null; }
    @Override public Uri insert(Uri uri, ContentValues v) { return null; }
    @Override public int delete(Uri uri, String s, String[] a) { return 0; }
    @Override public int update(Uri uri, ContentValues v, String s, String[] a) { return 0; }
}

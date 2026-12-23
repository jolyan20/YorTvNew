package sa.yourtv.v2.screensaver;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

/**
 * A TCL refuses this app's foreground service and freezes the app while another one is open, 220 seconds after its last
 * start() or 80 after a broadcast (measured 2026-12-23): no phone page, no adhan over apps, and a sound lowered for the
 * adhan that stays low. On such a TV an alarm calls start() every minute, which puts the freezing off; an alarm, because
 * its broadcast also wakes an app already frozen. ControlService asks for the next one only while the TV refuses.
 */
public class Wake extends BroadcastReceiver {
    private static final long EVERY_MS = 60_000;

    static void soon(Context c) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        PendingIntent pi = PendingIntent.getBroadcast(c, 8, new Intent(c, Wake.class),
            PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0));
        long at = System.currentTimeMillis() + EVERY_MS;
        try {
            if (Build.VERSION.SDK_INT >= 23) am.setExactAndAllowWhileIdle(AlarmManager.RTC, at, pi);
            else am.setExact(AlarmManager.RTC, at, pi);
        } catch (SecurityException e) { am.set(AlarmManager.RTC, at, pi); }   // exact alarms not allowed on this TV
    }

    @Override
    public void onReceive(Context c, Intent i) { ControlService.start(c); }
}

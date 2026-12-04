package `in`.satym.studybuddy.guard

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import `in`.satym.studybuddy.MainActivity
import `in`.satym.studybuddy.R

/**
 * The single quiet summary notification for the inbox.
 *
 * It intentionally carries only a count and a route hint. App names and notification
 * text stay in the inbox page, so a passer-by reading the lock screen learns nothing
 * about what was held. The channel is low importance and silent: a held notification
 * should not itself become a new interruption.
 */
object NotificationInboxNotifier {
    private const val CHANNEL_ID = "studybuddy_notification_inbox"
    private const val NOTIFICATION_ID = 0x5B61

    fun postSummary(context: Context) {
        val summary = NotificationInboxStore.summary(context)
        if (summary.total <= 0) {
            cancel(context)
            return
        }
        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
            ?: return
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            manager.createNotificationChannel(
                NotificationChannel(
                    CHANNEL_ID,
                    "Held notifications",
                    NotificationManager.IMPORTANCE_LOW
                ).apply {
                    description = "A quiet count of notifications waiting in your StudyBuddy inbox"
                }
            )
        }

        val open = PendingIntent.getActivity(
            context,
            NOTIFICATION_ID,
            Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val text = if (summary.total == 1) {
            "1 notification is waiting in your inbox"
        } else {
            "${summary.total} notifications are waiting in your inbox"
        }
        val notification = NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_studybuddy)
            .setContentTitle("Notifications held for later")
            .setContentText(text)
            .setStyle(
                NotificationCompat.BigTextStyle().bigText(
                    "$text. Open StudyBuddy, then Settings → Notification inbox to read them."
                )
            )
            .setContentIntent(open)
            .setAutoCancel(true)
            .setOnlyAlertOnce(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setSilent(true)
            .build()
        runCatching { NotificationManagerCompat.from(context).notify(NOTIFICATION_ID, notification) }
    }

    fun cancel(context: Context) {
        runCatching { NotificationManagerCompat.from(context).cancel(NOTIFICATION_ID) }
    }
}

package `in`.satym.studybuddy.guard

import android.app.Notification
import android.app.NotificationManager
import android.content.Context
import android.os.Build
import android.service.notification.StatusBarNotification

/**
 * Adapts a posted notification into a locally stored inbox item.
 *
 * This is the only place that reads notification content. The decision itself lives
 * in [NotificationInboxPolicy] so it can be tested without Android. Titles and text
 * are truncated here and again when they are read back from storage, which keeps a
 * single very long notification from using an unbounded amount of memory.
 */
object NotificationInbox {

    fun captureIfWanted(
        context: Context,
        sbn: StatusBarNotification,
        settings: NotificationInboxSettings,
        focusActive: Boolean
    ): NotificationInboxItem? {
        val notification = sbn.notification
        val extras = notification.extras ?: return null

        val title = (extras.getCharSequence(Notification.EXTRA_TITLE)
            ?: extras.getCharSequence(Notification.EXTRA_TITLE_BIG))
            ?.toString()
            ?.trim()
            .orEmpty()
        val text = (extras.getCharSequence(Notification.EXTRA_BIG_TEXT)
            ?: extras.getCharSequence(Notification.EXTRA_TEXT)
            ?: extras.getCharSequence(Notification.EXTRA_SUB_TEXT))
            ?.toString()
            ?.trim()
            .orEmpty()

        val candidate = InboxCandidate(
            packageName = sbn.packageName,
            category = notification.category,
            isOngoing = sbn.isOngoing,
            isGroupSummary = (notification.flags and Notification.FLAG_GROUP_SUMMARY) != 0,
            hasText = title.isNotEmpty() || text.isNotEmpty()
        )
        if (!NotificationInboxPolicy.shouldCapture(
                candidate = candidate,
                selfPackage = context.packageName,
                blockedPackages = settings.blockedPackages,
                onlyDuringFocus = settings.onlyDuringFocus,
                focusActive = focusActive
            )
        ) {
            return null
        }

        val channelId = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            notification.channelId
        } else {
            null
        }
        val channelName = channelId?.let { id ->
            runCatching {
                (context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager)
                    ?.getNotificationChannel(id)
                    ?.name
                    ?.toString()
                    ?.trim()
                    ?.takeIf { it.isNotEmpty() }
            }.getOrNull()
        }
        val label = runCatching {
            val pm = context.packageManager
            pm.getApplicationLabel(pm.getApplicationInfo(sbn.packageName, 0)).toString()
        }.getOrDefault(GuardApps.label(sbn.packageName))

        val key = sbn.key?.trim().orEmpty()
        if (key.isEmpty()) return null

        return NotificationInboxItem(
            id = key.take(NotificationInboxStore.MAX_ID_LENGTH),
            packageName = sbn.packageName,
            appLabel = label.take(NotificationInboxStore.MAX_LABEL_LENGTH),
            title = title.take(NotificationInboxStore.MAX_TITLE_LENGTH),
            text = text.take(NotificationInboxStore.MAX_TEXT_LENGTH),
            channelId = channelId?.take(NotificationInboxStore.MAX_LABEL_LENGTH),
            channelName = channelName?.take(NotificationInboxStore.MAX_LABEL_LENGTH),
            postedAt = sbn.postTime.takeIf { it > 0L } ?: System.currentTimeMillis()
        )
    }
}

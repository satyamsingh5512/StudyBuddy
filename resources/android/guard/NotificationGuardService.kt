package `in`.satym.studybuddy.guard

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import `in`.satym.studybuddy.MainActivity
import `in`.satym.studybuddy.R
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors

/**
 * The single notification listener for StudyBuddy. It serves two deliberately
 * separate features:
 *
 * 1. **Scroll Guard focus holding.** While a focus session runs, notifications from
 *    feed apps are *snoozed* until roughly the session's planned end, so they
 *    reappear by themselves afterwards. This path keeps only the package name and a
 *    per-app counter; titles, text and senders are never read into storage.
 *
 * 2. **The notification inbox.** When the user explicitly turns it on, notifications
 *    from the apps they selected are dismissed from the shade and a bounded local copy
 *    is kept in [NotificationInboxStore] for later reading. This is the only path that
 *    reads title/text. It never uploads anything, skips ongoing and safety-critical
 *    categories (see [NotificationInboxPolicy]), and expires items after the retention
 *    window. If the inbox does not want a notification, the focus-holding path still
 *    gets its chance.
 *
 * Both paths need Android 8. Below that the service does nothing rather than cancel,
 * because cancelling without a way to re-present the original would lose the alert.
 */
class NotificationGuardService : NotificationListenerService() {

    private lateinit var executor: ExecutorService

    override fun onCreate() {
        super.onCreate()
        executor = Executors.newSingleThreadExecutor()
    }

    override fun onDestroy() {
        if (::executor.isInitialized) executor.shutdownNow()
        super.onDestroy()
    }

    override fun onListenerConnected() {
        super.onListenerConnected()
        runInBackground {
            NotificationInboxStore.prune(this)
            postSummaryIfSessionEnded()
            NotificationInboxNotifier.postSummary(this)
        }
    }

    override fun onNotificationPosted(sbn: StatusBarNotification?) {
        val notification = sbn ?: return
        if (notification.packageName == packageName) return
        if (notification.isOngoing) return
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return

        val key = notification.key
        val pkg = notification.packageName
        runInBackground {
            // SharedPreferences can touch disk on first access, so settings are read on
            // this executor rather than on the main thread that delivers the callback.
            val inbox = NotificationInboxStore.settings(this)
            val guard = GuardStore.settings(this)
            if (!inbox.enabled && !guard.notificationGuard) return@runInBackground

            val session = GuardFocus.activeSession(this)

            // The inbox is the explicit, opt-in path. It wins when it wants a
            // notification because it is about to cancel and store it; snoozing the
            // same alert as well would leave a second copy to reappear later.
            if (inbox.enabled) {
                val item = NotificationInbox.captureIfWanted(this, notification, inbox, session != null)
                // Only keep a copy once the original has actually left the shade. If the
                // platform refuses the cancel, fall through so focus holding can still
                // snooze it instead of leaving a duplicate in two places.
                if (item != null && runCatching { cancelNotification(key) }.isSuccess) {
                    NotificationInboxStore.add(this, item)
                    NotificationInboxNotifier.postSummary(this)
                    return@runInBackground
                }
            }

            if (!guard.notificationGuard) return@runInBackground
            if (session == null) {
                postSummaryIfSessionEnded()
                return@runInBackground
            }
            val guarded = pkg in GuardApps.FEED_APPS ||
                (guard.guardMessagingNotifications && pkg in GuardApps.MESSAGING_APPS)
            if (!guarded) return@runInBackground

            // Snooze in chunks of at most HOLD_CHUNK_MS rather than to the planned end. A
            // session ended early would otherwise keep notifications away for as long as
            // it had left; with chunks, anything still held reappears within ten minutes,
            // and is simply snoozed again if the session is still running.
            val holdMs = minOf(GuardFocus.remainingMs(session), HOLD_CHUNK_MS)
            runCatching { snoozeNotification(key, holdMs) }.onSuccess {
                if (countedSessionId != session.id) {
                    countedSessionId = session.id
                    countedKeys.clear()
                }
                // A re-snoozed notification comes back with the same key; count it once.
                if (countedKeys.add(key)) GuardStore.recordHeldNotification(this, session.id, pkg)
            }
        }
    }

    /** Keys already counted for [countedSessionId]. Touched only on [executor]. */
    private val countedKeys = HashSet<String>()
    private var countedSessionId: String? = null

    private fun runInBackground(work: () -> Unit) {
        if (!::executor.isInitialized || executor.isShutdown) return
        runCatching { executor.execute { runCatching(work) } }
    }

    /** Post the "held during focus" summary once the session that held them has ended. */
    private fun postSummaryIfSessionEnded() {
        val heldFor = GuardStore.heldSessionId(this) ?: return
        val active = GuardFocus.activeSession(this)
        if (active != null && active.id == heldFor) return
        val counts = GuardStore.drainHeldNotifications(this)
        if (counts.isEmpty()) return
        postSummary(this, counts)
    }

    companion object {
        private const val CHANNEL_ID = "studybuddy_guard_summary"
        private const val NOTIFICATION_ID = 0x5B60
        private const val HOLD_CHUNK_MS = 10 * 60_000L

        fun isAccessGranted(context: Context): Boolean =
            NotificationManagerCompat.getEnabledListenerPackages(context).contains(context.packageName)

        fun accessSettingsIntent(): Intent =
            Intent("android.settings.ACTION_NOTIFICATION_LISTENER_SETTINGS").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)

        internal fun postSummary(context: Context, counts: Map<String, Int>) {
            val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                manager.createNotificationChannel(
                    NotificationChannel(CHANNEL_ID, "Focus summaries", NotificationManager.IMPORTANCE_LOW).apply {
                        description = "How many notifications Scroll Guard held while you focused"
                    }
                )
            }
            val total = counts.values.sum()
            val apps = counts.entries.sortedByDescending { it.value }
                .joinToString(", ") { "${GuardApps.label(it.key)} ${it.value}" }
            val open = PendingIntent.getActivity(
                context,
                NOTIFICATION_ID,
                Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            val notification = NotificationCompat.Builder(context, CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_stat_studybuddy)
                .setContentTitle(if (total == 1) "1 notification waited for you" else "$total notifications waited for you")
                .setContentText(apps)
                .setStyle(NotificationCompat.BigTextStyle().bigText("Held during your focus session: $apps. They return to your notification shade within a few minutes."))
                .setContentIntent(open)
                .setAutoCancel(true)
                .setPriority(NotificationCompat.PRIORITY_LOW)
                .build()
            runCatching { NotificationManagerCompat.from(context).notify(NOTIFICATION_ID, notification) }
        }
    }
}

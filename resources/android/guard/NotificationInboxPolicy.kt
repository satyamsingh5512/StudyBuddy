package `in`.satym.studybuddy.guard

/**
 * The facts needed to decide whether one posted notification belongs in the inbox.
 *
 * Deliberately free of Android types so the decision can be unit-tested on the JVM.
 * The listener adapts a `StatusBarNotification` into this shape; the store and the
 * notifier never make the decision themselves.
 */
data class InboxCandidate(
    val packageName: String,
    val category: String?,
    val isOngoing: Boolean,
    val isGroupSummary: Boolean,
    val hasText: Boolean
)

/**
 * Decides which notifications the inbox may intercept.
 *
 * The inbox is opt-in per app: an app is only considered when the user selected it.
 * Within a selected app, anything that is not a normal, dismissible alert is left
 * alone — calls, alarms, calendar events, reminders, navigation, media transport,
 * progress and system/service notifications all stay in the shade. A group summary is
 * skipped because the individual child notifications carry the useful content.
 */
object NotificationInboxPolicy {

    /**
     * Categories that must never be held. These are the notifications a person may
     * need at a glance, and holding them could make the phone less safe rather than
     * less distracting. Message/email categories are intentionally absent: if the user
     * selected a messaging app, holding its messages is their explicit choice.
     */
    val SAFE_CATEGORIES = setOf(
        "call",
        "alarm",
        "event",
        "reminder",
        "transport",
        "progress",
        "service",
        "system",
        "navigation"
    )

    fun shouldCapture(
        candidate: InboxCandidate,
        selfPackage: String,
        blockedPackages: Set<String>,
        onlyDuringFocus: Boolean,
        focusActive: Boolean
    ): Boolean {
        if (candidate.packageName == selfPackage) return false
        if (candidate.packageName !in blockedPackages) return false
        if (candidate.isOngoing) return false
        if (candidate.isGroupSummary) return false
        if (!candidate.hasText) return false

        val category = candidate.category
        if (category != null && category in SAFE_CATEGORIES) return false

        if (onlyDuringFocus && !focusActive) return false
        return true
    }
}

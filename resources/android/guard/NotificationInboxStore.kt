package `in`.satym.studybuddy.guard

import android.content.Context
import android.content.SharedPreferences
import org.json.JSONArray
import org.json.JSONObject
import java.util.Calendar

/**
 * User-facing notification inbox settings.
 *
 * @property enabled Whether selected apps' notifications are held at all.
 * @property onlyDuringFocus When true, holding only happens while a focus session is active.
 * @property retentionDays How long a held item stays available, in days.
 * @property blockedPackages The apps the user selected. Nothing else is ever held.
 */
data class NotificationInboxSettings(
    val enabled: Boolean = false,
    val onlyDuringFocus: Boolean = true,
    val retentionDays: Int = NotificationInboxStore.DEFAULT_RETENTION_DAYS,
    val blockedPackages: Set<String> = emptySet()
)

/** One notification kept locally for later reading. */
data class NotificationInboxItem(
    val id: String,
    val packageName: String,
    val appLabel: String,
    val title: String,
    val text: String,
    val channelId: String?,
    val channelName: String?,
    val postedAt: Long
) {
    fun toJson(): JSONObject = JSONObject()
        .put("id", id)
        .put("packageName", packageName)
        .put("appLabel", appLabel)
        .put("title", title)
        .put("text", text)
        .put("channelId", channelId ?: JSONObject.NULL)
        .put("channelName", channelName ?: JSONObject.NULL)
        .put("postedAt", postedAt)
}

data class NotificationInboxSummary(val today: Int, val total: Int)

/**
 * Persistence for the notification inbox.
 *
 * SharedPreferences rather than Room because every read and write is a small JSON
 * document touched from the listener callback or a plugin call, and the listener
 * must never block on a database open. The document is capped at [MAX_ITEMS] and
 * every read filters by the retention window, so a corrupt or externally edited
 * value cannot make the list unbounded.
 *
 * Nothing here performs I/O other than the local preferences file. In particular,
 * there is deliberately no network path: notification titles and text are the most
 * sensitive data this app touches and they stay on the device.
 */
object NotificationInboxStore {
    const val PREFS_NAME = "studybuddy_notification_inbox"

    const val MAX_ITEMS = 200
    const val MIN_RETENTION_DAYS = 1
    const val MAX_RETENTION_DAYS = 30
    const val DEFAULT_RETENTION_DAYS = 7
    const val MAX_BLOCKED_PACKAGES = 50
    const val MAX_ID_LENGTH = 512
    const val MAX_TITLE_LENGTH = 160
    const val MAX_TEXT_LENGTH = 600
    const val MAX_LABEL_LENGTH = 80

    private const val KEY_ENABLED = "enabled"
    private const val KEY_ONLY_DURING_FOCUS = "only_during_focus"
    private const val KEY_RETENTION_DAYS = "retention_days"
    private const val KEY_BLOCKED_PACKAGES = "blocked_packages"
    private const val KEY_ITEMS = "items"

    private val lock = Any()
    private val PACKAGE_PATTERN = Regex("^[a-zA-Z][a-zA-Z0-9_]*(\\.[a-zA-Z0-9_]+)+$")

    /** The feed apps the UI offers as a one-tap starting selection. */
    val SUGGESTED_PACKAGES: Set<String> = GuardApps.FEED_APPS

    private fun prefs(context: Context): SharedPreferences =
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    // ------------------------------------------------------------------ settings

    fun settings(context: Context): NotificationInboxSettings {
        val p = prefs(context)
        return NotificationInboxSettings(
            enabled = p.getBoolean(KEY_ENABLED, false),
            onlyDuringFocus = p.getBoolean(KEY_ONLY_DURING_FOCUS, true),
            retentionDays = p.getInt(KEY_RETENTION_DAYS, DEFAULT_RETENTION_DAYS)
                .coerceIn(MIN_RETENTION_DAYS, MAX_RETENTION_DAYS),
            blockedPackages = decodePackages(p.getString(KEY_BLOCKED_PACKAGES, null))
        )
    }

    fun setEnabled(context: Context, enabled: Boolean) {
        // Turning the switch on does not select any app. Holding is opt-in per app, and
        // silently choosing apps for the user would make that promise false. The UI
        // offers the same feed-app suggestions as a one-tap button instead.
        prefs(context).edit().putBoolean(KEY_ENABLED, enabled).apply()
    }

    fun setOnlyDuringFocus(context: Context, onlyDuringFocus: Boolean) {
        prefs(context).edit().putBoolean(KEY_ONLY_DURING_FOCUS, onlyDuringFocus).apply()
    }

    fun setRetentionDays(context: Context, days: Int) {
        require(days in MIN_RETENTION_DAYS..MAX_RETENTION_DAYS) {
            "The inbox keeps items for $MIN_RETENTION_DAYS to $MAX_RETENTION_DAYS days."
        }
        prefs(context).edit().putInt(KEY_RETENTION_DAYS, days).apply()
        prune(context)
    }

    fun blockedPackages(context: Context): Set<String> =
        decodePackages(prefs(context).getString(KEY_BLOCKED_PACKAGES, null))

    fun setBlockedPackages(context: Context, packages: Set<String>) {
        val cleaned = packages.asSequence()
            .map { it.trim() }
            .filter { PACKAGE_PATTERN.matches(it) }
            .distinct()
            .take(MAX_BLOCKED_PACKAGES)
            .toSet()
        prefs(context).edit().putString(KEY_BLOCKED_PACKAGES, encodePackages(cleaned)).apply()
    }

    // --------------------------------------------------------------------- items

    fun add(context: Context, item: NotificationInboxItem) {
        synchronized(lock) {
            val cutoff = retentionCutoffMs(settings(context).retentionDays)
            val merged = (load(context).filterNot { it.id == item.id } + item)
                .filter { it.postedAt >= cutoff }
                .sortedByDescending { it.postedAt }
                .take(MAX_ITEMS)
            save(context, merged)
        }
    }

    fun items(context: Context): List<NotificationInboxItem> = synchronized(lock) {
        val cutoff = retentionCutoffMs(settings(context).retentionDays)
        load(context)
            .filter { it.postedAt >= cutoff }
            .sortedByDescending { it.postedAt }
            .take(MAX_ITEMS)
    }

    fun summary(context: Context): NotificationInboxSummary {
        val items = items(context)
        val todayStart = startOfDayMs()
        return NotificationInboxSummary(
            today = items.count { it.postedAt >= todayStart },
            total = items.size
        )
    }

    fun delete(context: Context, id: String) {
        synchronized(lock) {
            save(context, load(context).filterNot { it.id == id })
        }
    }

    fun clear(context: Context) {
        synchronized(lock) {
            prefs(context).edit().remove(KEY_ITEMS).apply()
        }
    }

    /** Drops items outside the current retention window and over the item cap. */
    fun prune(context: Context) {
        synchronized(lock) {
            val current = load(context)
            val cutoff = retentionCutoffMs(settings(context).retentionDays)
            val kept = current
                .filter { it.postedAt >= cutoff }
                .sortedByDescending { it.postedAt }
                .take(MAX_ITEMS)
            if (kept.size != current.size) save(context, kept)
        }
    }

    // --------------------------------------------------------------- serialisation

    private fun load(context: Context): List<NotificationInboxItem> {
        val raw = prefs(context).getString(KEY_ITEMS, null) ?: return emptyList()
        val array = runCatching { JSONArray(raw) }.getOrNull() ?: return emptyList()
        return (0 until array.length()).mapNotNull { index ->
            array.optJSONObject(index)?.let(::itemFromJson)
        }
    }

    private fun save(context: Context, items: List<NotificationInboxItem>) {
        val array = JSONArray()
        items.forEach { array.put(it.toJson()) }
        prefs(context).edit().putString(KEY_ITEMS, array.toString()).apply()
    }

    private fun itemFromJson(obj: JSONObject): NotificationInboxItem? {
        val id = obj.optString("id").trim().take(MAX_ID_LENGTH)
        val packageName = obj.optString("packageName").trim()
        if (id.isEmpty() || !PACKAGE_PATTERN.matches(packageName)) return null
        return NotificationInboxItem(
            id = id,
            packageName = packageName,
            appLabel = obj.optString("appLabel", packageName).take(MAX_LABEL_LENGTH),
            title = obj.optString("title").take(MAX_TITLE_LENGTH),
            text = obj.optString("text").take(MAX_TEXT_LENGTH),
            channelId = obj.optString("channelId").takeIf { it.isNotBlank() }?.take(MAX_LABEL_LENGTH),
            channelName = obj.optString("channelName").takeIf { it.isNotBlank() }?.take(MAX_LABEL_LENGTH),
            postedAt = obj.optLong("postedAt", 0L)
        )
    }

    private fun encodePackages(packages: Set<String>): String {
        val array = JSONArray()
        packages.sorted().forEach { array.put(it) }
        return array.toString()
    }

    private fun decodePackages(raw: String?): Set<String> {
        if (raw.isNullOrBlank()) return emptySet()
        val array = runCatching { JSONArray(raw) }.getOrNull() ?: return emptySet()
        return (0 until array.length()).asSequence()
            .map { array.optString(it).trim() }
            .filter { PACKAGE_PATTERN.matches(it) }
            .distinct()
            .take(MAX_BLOCKED_PACKAGES)
            .toSet()
    }

    private fun retentionCutoffMs(days: Int): Long {
        val safeDays = days.coerceIn(MIN_RETENTION_DAYS, MAX_RETENTION_DAYS)
        return System.currentTimeMillis() - safeDays * 24L * 60L * 60L * 1000L
    }

    private fun startOfDayMs(): Long {
        val calendar = Calendar.getInstance()
        calendar.set(Calendar.HOUR_OF_DAY, 0)
        calendar.set(Calendar.MINUTE, 0)
        calendar.set(Calendar.SECOND, 0)
        calendar.set(Calendar.MILLISECOND, 0)
        return calendar.timeInMillis
    }
}

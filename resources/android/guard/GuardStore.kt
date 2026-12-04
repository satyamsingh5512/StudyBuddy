package `in`.satym.studybuddy.guard

import android.content.Context
import android.content.SharedPreferences
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Locale

/**
 * User-facing Scroll Guard settings.
 *
 * @property difficulty The policy applied when a short-form feed is on screen.
 * @property doomscrollCheck Show a reality check after a long, scroll-heavy session in a feed app.
 * @property intentPrompt Ask how long the user means to stay when a feed app is opened.
 * @property allowSharedReels Let one reel play when it was opened from a chat or a DM.
 * @property notificationGuard Hold notifications from feed apps while a focus session runs.
 * @property guardMessagingNotifications Also hold notifications from messaging apps.
 * @property vibrate Give a short haptic cue when a pause appears.
 */
data class GuardSettings(
    val difficulty: GuardDifficulty = GuardDifficulty.BALANCED,
    val doomscrollCheck: Boolean = true,
    val intentPrompt: Boolean = false,
    val allowSharedReels: Boolean = true,
    val notificationGuard: Boolean = false,
    val guardMessagingNotifications: Boolean = false,
    val vibrate: Boolean = true
)

/** One day of Scroll Guard activity. Counters only — no content is ever kept. */
data class GuardDayStats(
    val date: String,
    val reels: Int = 0,
    val pausesShown: Int = 0,
    val closedFromPause: Int = 0,
    val continues: Int = 0,
    val doomscrollChecks: Int = 0,
    val notificationsHeld: Int = 0,
    val intentsSet: Int = 0,
    val guardPauses: Int = 0
) {
    fun toJson(): JSONObject = JSONObject()
        .put("reels", reels).put("pausesShown", pausesShown).put("closedFromPause", closedFromPause)
        .put("continues", continues).put("doomscrollChecks", doomscrollChecks)
        .put("notificationsHeld", notificationsHeld).put("intentsSet", intentsSet)
        .put("guardPauses", guardPauses)

    companion object {
        fun fromJson(date: String, json: JSONObject) = GuardDayStats(
            date = date,
            reels = json.optInt("reels"),
            pausesShown = json.optInt("pausesShown"),
            closedFromPause = json.optInt("closedFromPause"),
            continues = json.optInt("continues"),
            doomscrollChecks = json.optInt("doomscrollChecks"),
            notificationsHeld = json.optInt("notificationsHeld"),
            intentsSet = json.optInt("intentsSet"),
            guardPauses = json.optInt("guardPauses")
        )
    }
}

/**
 * Persistence for Scroll Guard. Plain SharedPreferences because every read happens on
 * an accessibility callback, where SharedPreferences is an in-memory map lookup and
 * Room or DataStore would block the main thread.
 *
 * Times that must survive a process restart (extensions, pauses, intents) are wall-clock
 * milliseconds. They span minutes, so a clock change only ever shortens or lengthens one
 * extension; it cannot unlock anything permanently.
 */
object GuardStore {
    const val PREFS_NAME = "studybuddy_guard"

    private const val KEY_DIFFICULTY = "difficulty"
    private const val KEY_DOOMSCROLL = "doomscroll_check"
    private const val KEY_INTENT_PROMPT = "intent_prompt"
    private const val KEY_SHARED_REELS = "allow_shared_reels"
    private const val KEY_NOTIFICATION_GUARD = "notification_guard"
    private const val KEY_NOTIFICATION_MESSAGING = "notification_guard_messaging"
    private const val KEY_VIBRATE = "vibrate"
    private const val KEY_PAUSED_UNTIL = "paused_until_ms"
    private const val KEY_GRANT_PREFIX = "grant_until_"
    private const val KEY_INTENT_PREFIX = "intent_until_"
    private const val KEY_INTENT_MINUTES_PREFIX = "intent_minutes_"
    private const val KEY_LAST_PROMPT_PREFIX = "last_prompt_"
    private const val KEY_HISTORY = "history"
    private const val KEY_HELD_SESSION = "held_session_id"
    private const val KEY_HELD_COUNTS = "held_counts"

    /** Days of history kept for the weekly strip on the settings screen. */
    private const val HISTORY_DAYS = 7

    private fun prefs(context: Context): SharedPreferences =
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    // ------------------------------------------------------------------ settings

    fun settings(context: Context): GuardSettings {
        val p = prefs(context)
        return GuardSettings(
            difficulty = GuardDifficulty.parse(p.getString(KEY_DIFFICULTY, null)),
            doomscrollCheck = p.getBoolean(KEY_DOOMSCROLL, true),
            intentPrompt = p.getBoolean(KEY_INTENT_PROMPT, false),
            allowSharedReels = p.getBoolean(KEY_SHARED_REELS, true),
            notificationGuard = p.getBoolean(KEY_NOTIFICATION_GUARD, false),
            guardMessagingNotifications = p.getBoolean(KEY_NOTIFICATION_MESSAGING, false),
            vibrate = p.getBoolean(KEY_VIBRATE, true)
        )
    }

    fun setSettings(context: Context, settings: GuardSettings) {
        prefs(context).edit()
            .putString(KEY_DIFFICULTY, settings.difficulty.name)
            .putBoolean(KEY_DOOMSCROLL, settings.doomscrollCheck)
            .putBoolean(KEY_INTENT_PROMPT, settings.intentPrompt)
            .putBoolean(KEY_SHARED_REELS, settings.allowSharedReels)
            .putBoolean(KEY_NOTIFICATION_GUARD, settings.notificationGuard)
            .putBoolean(KEY_NOTIFICATION_MESSAGING, settings.guardMessagingNotifications)
            .putBoolean(KEY_VIBRATE, settings.vibrate)
            .apply()
    }

    // ------------------------------------------------------------- pause / grants

    fun pausedUntilMs(context: Context): Long = prefs(context).getLong(KEY_PAUSED_UNTIL, 0L)

    fun isPaused(context: Context, nowMs: Long = System.currentTimeMillis()): Boolean =
        pausedUntilMs(context) > nowMs

    fun pause(context: Context, minutes: Int, nowMs: Long = System.currentTimeMillis()) {
        prefs(context).edit().putLong(KEY_PAUSED_UNTIL, nowMs + minutes * 60_000L).apply()
        bump(context) { it.copy(guardPauses = it.guardPauses + 1) }
    }

    fun resume(context: Context) {
        prefs(context).edit().putLong(KEY_PAUSED_UNTIL, 0L).apply()
    }

    fun grantActive(context: Context, packageName: String, nowMs: Long = System.currentTimeMillis()): Boolean =
        prefs(context).getLong(KEY_GRANT_PREFIX + packageName, 0L) > nowMs

    /** Record a "continue" from the mindful pause. Counts against the day's quota. */
    fun grant(context: Context, packageName: String, minutes: Int, nowMs: Long = System.currentTimeMillis()) {
        prefs(context).edit().putLong(KEY_GRANT_PREFIX + packageName, nowMs + minutes * 60_000L).apply()
        bump(context) { it.copy(continues = it.continues + 1) }
    }

    // ------------------------------------------------------------------- intents

    /** When the user's chosen time in [packageName] runs out, or 0 if none is set. */
    fun intentUntilMs(context: Context, packageName: String): Long =
        prefs(context).getLong(KEY_INTENT_PREFIX + packageName, 0L)

    fun intentMinutes(context: Context, packageName: String): Int =
        prefs(context).getInt(KEY_INTENT_MINUTES_PREFIX + packageName, 0)

    fun setIntent(context: Context, packageName: String, minutes: Int, nowMs: Long = System.currentTimeMillis()) {
        prefs(context).edit()
            .putLong(KEY_INTENT_PREFIX + packageName, nowMs + minutes * 60_000L)
            .putInt(KEY_INTENT_MINUTES_PREFIX + packageName, minutes)
            .apply()
        bump(context) { it.copy(intentsSet = it.intentsSet + 1) }
    }

    /** Extend a running intent after "continue" on a time-up pause, without counting a new intent. */
    fun extendIntent(context: Context, packageName: String, minutes: Int, nowMs: Long = System.currentTimeMillis()) {
        prefs(context).edit().putLong(KEY_INTENT_PREFIX + packageName, nowMs + minutes * 60_000L).apply()
    }

    fun clearIntent(context: Context, packageName: String) {
        prefs(context).edit()
            .remove(KEY_INTENT_PREFIX + packageName)
            .remove(KEY_INTENT_MINUTES_PREFIX + packageName)
            .apply()
    }

    fun lastPromptMs(context: Context, packageName: String): Long =
        prefs(context).getLong(KEY_LAST_PROMPT_PREFIX + packageName, 0L)

    fun markPrompted(context: Context, packageName: String, nowMs: Long = System.currentTimeMillis()) {
        prefs(context).edit().putLong(KEY_LAST_PROMPT_PREFIX + packageName, nowMs).apply()
    }

    // --------------------------------------------------------------------- stats

    fun today(context: Context): GuardDayStats = history(context).lastOrNull { it.date == todayKey() }
        ?: GuardDayStats(todayKey())

    /** The last [HISTORY_DAYS] days, oldest first, with missing days filled as zero. */
    fun week(context: Context): List<GuardDayStats> {
        val byDate = history(context).associateBy { it.date }
        val calendar = Calendar.getInstance()
        val days = ArrayList<GuardDayStats>(HISTORY_DAYS)
        calendar.add(Calendar.DAY_OF_YEAR, -(HISTORY_DAYS - 1))
        repeat(HISTORY_DAYS) {
            val key = dateKey(calendar)
            days.add(byDate[key] ?: GuardDayStats(key))
            calendar.add(Calendar.DAY_OF_YEAR, 1)
        }
        return days
    }

    fun recordReel(context: Context) = bump(context) { it.copy(reels = it.reels + 1) }
    fun recordPauseShown(context: Context, reason: PauseReason) = bump(context) {
        it.copy(
            pausesShown = it.pausesShown + 1,
            doomscrollChecks = it.doomscrollChecks + if (reason == PauseReason.DOOMSCROLL) 1 else 0
        )
    }
    fun recordClosedFromPause(context: Context) = bump(context) { it.copy(closedFromPause = it.closedFromPause + 1) }

    @Synchronized
    private fun bump(context: Context, change: (GuardDayStats) -> GuardDayStats) {
        val today = todayKey()
        val all = history(context).associateBy { it.date }.toMutableMap()
        all[today] = change(all[today] ?: GuardDayStats(today))
        val kept = all.values.sortedBy { it.date }.takeLast(HISTORY_DAYS)
        val json = JSONObject()
        kept.forEach { json.put(it.date, it.toJson()) }
        prefs(context).edit().putString(KEY_HISTORY, json.toString()).apply()
    }

    private fun history(context: Context): List<GuardDayStats> {
        val raw = prefs(context).getString(KEY_HISTORY, null) ?: return emptyList()
        return runCatching {
            val json = JSONObject(raw)
            json.keys().asSequence().map { GuardDayStats.fromJson(it, json.getJSONObject(it)) }
                .sortedBy { it.date }.toList()
        }.getOrDefault(emptyList())
    }

    // ------------------------------------------------- notifications held in focus

    /**
     * Count a notification held during [sessionId]. Per-app counts only; the title and
     * text are never read into storage.
     */
    @Synchronized
    fun recordHeldNotification(context: Context, sessionId: String, packageName: String) {
        val p = prefs(context)
        val counts = if (p.getString(KEY_HELD_SESSION, null) == sessionId) {
            runCatching { JSONObject(p.getString(KEY_HELD_COUNTS, "{}") ?: "{}") }.getOrDefault(JSONObject())
        } else {
            JSONObject()
        }
        counts.put(packageName, counts.optInt(packageName) + 1)
        p.edit().putString(KEY_HELD_SESSION, sessionId).putString(KEY_HELD_COUNTS, counts.toString()).apply()
        bump(context) { it.copy(notificationsHeld = it.notificationsHeld + 1) }
    }

    /** Take and clear the counts held during the last session, for the summary notification. */
    @Synchronized
    fun drainHeldNotifications(context: Context): Map<String, Int> {
        val p = prefs(context)
        val raw = p.getString(KEY_HELD_COUNTS, null) ?: return emptyMap()
        p.edit().remove(KEY_HELD_COUNTS).remove(KEY_HELD_SESSION).apply()
        return runCatching {
            val json = JSONObject(raw)
            json.keys().asSequence().associateWith { json.optInt(it) }.filterValues { it > 0 }
        }.getOrDefault(emptyMap())
    }

    fun heldSessionId(context: Context): String? = prefs(context).getString(KEY_HELD_SESSION, null)

    private fun todayKey(): String = dateKey(Calendar.getInstance())

    private fun dateKey(calendar: Calendar): String =
        SimpleDateFormat("yyyy-MM-dd", Locale.US).format(calendar.time)
}

/** Package groups Scroll Guard cares about. */
object GuardApps {
    const val YOUTUBE = "com.google.android.youtube"
    const val INSTAGRAM = "com.instagram.android"
    const val FACEBOOK = "com.facebook.katana"
    const val SNAPCHAT = "com.snapchat.android"

    /** Apps whose main surface is an endless feed. Doomscroll checks and intent prompts apply here. */
    val FEED_APPS = setOf(
        YOUTUBE, INSTAGRAM, FACEBOOK, SNAPCHAT,
        "com.zhiliaoapp.musically", "com.ss.android.ugc.trill",
        "com.twitter.android", "com.reddit.frontpage", "com.pinterest",
        "com.instagram.barcelona", "com.linkedin.android"
    )

    /**
     * Apps a shared reel usually arrives from. Arriving in a feed straight from one of
     * these is the "someone sent me this" signal for [SharedReelGate].
     */
    val MESSAGING_APPS = setOf(
        "com.whatsapp", "com.whatsapp.w4b", "org.telegram.messenger", "org.thoughtcrime.securesms",
        "com.google.android.apps.messaging", "com.discord", "com.facebook.orca",
        "com.google.android.gm", "com.samsung.android.messaging", "com.Slack"
    )

    fun label(packageName: String): String = when (packageName) {
        YOUTUBE -> "YouTube"
        INSTAGRAM -> "Instagram"
        FACEBOOK -> "Facebook"
        SNAPCHAT -> "Snapchat"
        "com.zhiliaoapp.musically", "com.ss.android.ugc.trill" -> "TikTok"
        "com.twitter.android" -> "X"
        "com.reddit.frontpage" -> "Reddit"
        "com.pinterest" -> "Pinterest"
        "com.instagram.barcelona" -> "Threads"
        "com.linkedin.android" -> "LinkedIn"
        else -> "this app"
    }

    fun feedLabel(packageName: String): String = when (packageName) {
        YOUTUBE -> "Shorts"
        INSTAGRAM, FACEBOOK -> "Reels"
        SNAPCHAT -> "Spotlight"
        else -> "short videos"
    }
}

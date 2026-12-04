package `in`.satym.studybuddy.guard

import `in`.satym.studybuddy.shortsblock.AccessibilityNodeView

/**
 * Scroll Guard: how StudyBuddy responds once a short-form feed or a long scrolling
 * session has been recognised.
 *
 * Everything in this file is plain Kotlin with no Android dependency so the decisions
 * can be unit-tested on the JVM. The accessibility service gathers the facts, these
 * functions decide, and the activities only render the result.
 */

/**
 * How firmly the guard holds the line. Each level is a complete policy rather than a
 * set of independent knobs, so a user picks one sentence ("let me continue after a
 * short pause") instead of tuning six numbers that interact.
 *
 * @property waitSeconds How long the mindful pause runs before "continue" unlocks.
 * @property graceMinutes How long a "continue" lasts before the guard checks in again.
 * @property dailyContinues How many times per day "continue" may be chosen. 0 means the
 *   feed is simply closed, which is the behaviour StudyBuddy had before this level existed.
 * @property doomscrollMinutes Continuous, scroll-heavy minutes in a feed app before a
 *   reality check is shown.
 * @property pausesPerDay How many times per day the whole guard may be paused.
 */
enum class GuardDifficulty(
    val label: String,
    val summary: String,
    val waitSeconds: Int,
    val graceMinutes: Int,
    val dailyContinues: Int,
    val doomscrollMinutes: Int,
    val pausesPerDay: Int
) {
    GENTLE("Gentle", "A 5-second breather, then up to 6 short extensions a day.", 5, 5, 6, 30, 3),
    BALANCED("Balanced", "A 10-second pause, then up to 3 three-minute extensions a day.", 10, 3, 3, 20, 2),
    STRICT("Strict", "A 20-second pause and a single one-minute extension a day.", 20, 1, 1, 10, 1),
    HARDCORE("Hardcore", "Short-form feeds close immediately. No extensions, no pauses.", 0, 0, 0, 10, 0);

    val allowsContinue: Boolean get() = dailyContinues > 0

    companion object {
        fun parse(value: String?): GuardDifficulty =
            values().firstOrNull { it.name == value } ?: BALANCED
    }
}

/** Why a mindful pause is being shown; drives its copy and what "continue" grants. */
enum class PauseReason { REELS, DOOMSCROLL, TIME_UP;

    companion object {
        fun parse(value: String?): PauseReason = values().firstOrNull { it.name == value } ?: REELS
    }
}

/** The outcome of a short-form detection once every rule has been applied. */
sealed class GuardDecision {
    /** Let the feed run. [reason] is for logs and tests only. */
    data class Allow(val reason: String) : GuardDecision()

    /** Show the mindful pause. [canContinue] decides whether the extension button exists. */
    data class Pause(val canContinue: Boolean) : GuardDecision()

    /** Close the feed outright, as StudyBuddy always has. */
    object Block : GuardDecision()
}

/** Facts the service has gathered at the moment a short-form feed is on screen. */
data class ShortsFacts(
    val focusActive: Boolean,
    val strictActive: Boolean,
    val difficulty: GuardDifficulty,
    val guardPaused: Boolean,
    val grantActive: Boolean,
    val sharedReelAllowed: Boolean,
    val continuesUsedToday: Int
)

object GuardPolicy {

    /**
     * Decide what happens to a detected short-form feed.
     *
     * Order matters and each step is deliberate:
     * 1. A running focus session always closes the feed. The whole point of a session is
     *    that the decision was made in advance, so no level can soften it.
     * 2. A single reel opened from a share (a DM or a link from a chat app) is let through,
     *    so a friend's link can be watched without the whole feed opening up.
     * 3. A user-chosen pause or an extension already granted lets the feed run. Strict mode
     *    voids a pause, because a pause is exactly the shortcut strict mode exists to block.
     * 4. Hardcore closes, every other level pauses. Extensions are only offered while the
     *    day's quota lasts and strict mode is off.
     */
    fun decideShorts(facts: ShortsFacts): GuardDecision {
        if (facts.focusActive) return GuardDecision.Block
        if (facts.sharedReelAllowed) return GuardDecision.Allow("shared-reel")
        if (facts.guardPaused && !facts.strictActive) return GuardDecision.Allow("paused")
        if (facts.grantActive) return GuardDecision.Allow("grant")
        if (facts.difficulty == GuardDifficulty.HARDCORE) return GuardDecision.Block
        val continuesLeft = facts.difficulty.dailyContinues - facts.continuesUsedToday
        return GuardDecision.Pause(canContinue = continuesLeft > 0 && !facts.strictActive)
    }

    /**
     * Whether the whole guard may be paused right now. Never during focus or strict mode,
     * and never past the level's daily quota.
     */
    fun canPause(difficulty: GuardDifficulty, pausesUsedToday: Int, focusActive: Boolean, strictActive: Boolean): Boolean =
        !focusActive && !strictActive && pausesUsedToday < difficulty.pausesPerDay
}

/**
 * Recognises a continuous doomscroll from the pattern of activity rather than from
 * which screen is open, so it also covers the ordinary home feed, Explore and the
 * like — feeds that are not short-form video but are scrolled the same way.
 *
 * A session is the time since the user entered the app, broken by any gap longer than
 * [gapMs]. Each minute of the session is marked "active" when at least one scroll
 * happened in it. A reality check is due when the session is at least the threshold
 * long *and* most of its minutes were spent scrolling. The density requirement is what
 * separates scrolling from watching: someone who opens one long video and sits through
 * it produces content events but almost no scrolls, and must not be interrupted.
 */
class ScrollSession(private val gapMs: Long = DEFAULT_GAP_MS) {
    private var startMs = -1L
    private var lastMs = -1L
    private val activeMinutes = HashSet<Long>()

    val isRunning: Boolean get() = startMs >= 0

    /** Record activity. [scrolled] is true only for an actual scroll event. */
    fun onActivity(nowMs: Long, scrolled: Boolean) {
        // A negative delta means the monotonic clock restarted; treat it like a gap.
        if (startMs < 0 || nowMs - lastMs > gapMs || nowMs < lastMs) {
            startMs = nowMs
            activeMinutes.clear()
        }
        lastMs = nowMs
        if (scrolled) activeMinutes.add((nowMs - startMs) / MINUTE_MS)
    }

    fun elapsedMinutes(nowMs: Long): Long =
        if (startMs < 0 || nowMs < startMs) 0 else (nowMs - startMs) / MINUTE_MS

    /** Share of elapsed minutes in which the user scrolled, 0.0..1.0. */
    fun density(nowMs: Long): Double {
        if (startMs < 0 || nowMs < startMs) return 0.0
        val minutes = (nowMs - startMs) / MINUTE_MS + 1
        val active = activeMinutes.count { it < minutes }
        return active.toDouble() / minutes.toDouble()
    }

    fun isDoomscroll(nowMs: Long, thresholdMinutes: Int, minDensity: Double = DEFAULT_DENSITY): Boolean {
        if (thresholdMinutes <= 0 || startMs < 0) return false
        if (nowMs - lastMs > gapMs) return false
        return elapsedMinutes(nowMs) >= thresholdMinutes && density(nowMs) >= minDensity
    }

    fun reset() {
        startMs = -1L
        lastMs = -1L
        activeMinutes.clear()
    }

    companion object {
        const val MINUTE_MS = 60_000L
        const val DEFAULT_GAP_MS = 2 * MINUTE_MS
        const val DEFAULT_DENSITY = 0.8
    }
}

/**
 * Counts distinct videos watched in a short-form feed.
 *
 * Counting scroll events overcounts: one swipe produces several of them, a caption
 * expanding produces one, and an ad sliding in produces more. Instead each detection
 * pass computes a fingerprint of what is currently on screen (see [ReelFingerprint]),
 * and a new reel is counted only when that fingerprint changes. [minIntervalMs] keeps a
 * single swipe animation, which can pass through an intermediate frame, from counting
 * twice.
 *
 * When no fingerprint can be computed (an app showing no text at all), it falls back to
 * one count per scroll event with the same spacing.
 */
class ReelTracker(private val minIntervalMs: Long = DEFAULT_MIN_INTERVAL_MS) {
    private val lastFingerprint = HashMap<String, String>()
    private val lastCountedMs = HashMap<String, Long>()

    /** @return true when a new distinct reel has become the current one. */
    fun observe(packageName: String, fingerprint: String?, nowMs: Long, scrolled: Boolean): Boolean {
        val last = lastCountedMs[packageName]
        val spacedOut = last == null || nowMs - last >= minIntervalMs || nowMs < last
        if (fingerprint == null) {
            if (!scrolled || !spacedOut) return false
            lastCountedMs[packageName] = nowMs
            return true
        }
        val previous = lastFingerprint[packageName]
        if (previous == fingerprint) return false
        lastFingerprint[packageName] = fingerprint
        if (!spacedOut) return false
        lastCountedMs[packageName] = nowMs
        return true
    }

    /** Forget the current reel, e.g. when the user leaves the feed. */
    fun reset(packageName: String) {
        lastFingerprint.remove(packageName)
    }

    companion object {
        const val DEFAULT_MIN_INTERVAL_MS = 700L
    }
}

/**
 * Lets one reel through when it was opened from a share rather than browsed to.
 *
 * Someone sends a reel in a chat; watching it is not doomscrolling, but closing it on
 * sight teaches the user to switch the guard off. The feed is therefore allowed while
 * the first reel plays when it was entered within [fromOtherAppWindowMs] of arriving
 * from a messaging app, or within [fromDmWindowMs] of a direct-message thread having
 * been on screen in the same app. The very next reel ends the allowance.
 */
class SharedReelGate(
    private val fromOtherAppWindowMs: Long = 5_000L,
    private val fromDmWindowMs: Long = 20_000L
) {
    private var allowed = false
    private var reelsSinceEntry = 0

    val isAllowed: Boolean get() = allowed

    /** Call when a short-form feed becomes visible after not being visible. */
    fun onFeedEntered(nowMs: Long, arrivedFromMessagingAtMs: Long?, dmSeenAtMs: Long?) {
        reelsSinceEntry = 0
        allowed = within(nowMs, arrivedFromMessagingAtMs, fromOtherAppWindowMs) ||
            within(nowMs, dmSeenAtMs, fromDmWindowMs)
    }

    /** Call when [ReelTracker] reports a new distinct reel. */
    fun onNewReel() {
        reelsSinceEntry += 1
        if (reelsSinceEntry > 1) allowed = false
    }

    fun onFeedLeft() {
        allowed = false
        reelsSinceEntry = 0
    }

    private fun within(nowMs: Long, atMs: Long?, windowMs: Long): Boolean =
        atMs != null && nowMs >= atMs && nowMs - atMs <= windowMs
}

/**
 * Builds a fingerprint of the reel currently on screen from visible text and content
 * descriptions.
 *
 * Digits are stripped before hashing so a like counter ticking up or a progress label
 * changing does not look like a new video, and the labels of the feed's own chrome
 * (like, share, subscribe, the nav bar) are dropped because they are identical on every
 * reel. What remains is dominated by the creator handle and caption, which change on
 * every swipe. Only nodes reporting themselves visible are read, which excludes the
 * next reel the feed has already laid out off screen.
 *
 * Nothing here is stored: only a hash leaves this function.
 */
object ReelFingerprint {
    private val CHROME_LABELS = setOf(
        "like", "likes", "dislike", "comment", "comments", "share", "send", "save", "remix",
        "subscribe", "subscribed", "follow", "following", "more", "more options", "menu", "search",
        "home", "shorts", "reels", "subscriptions", "you", "library", "create", "camera",
        "profile", "explore", "back", "close", "sound", "audio", "mute", "unmute", "pause",
        "play", "view all", "see translation", "original audio", "sponsored", "ad"
    )

    fun of(root: AccessibilityNodeView, maxNodes: Int = 250, maxDepth: Int = 30): String? {
        val parts = sortedSetOf<String>()
        var scanned = 0
        val queue = ArrayDeque<Pair<AccessibilityNodeView, Int>>()
        queue.add(root to 0)
        while (queue.isNotEmpty() && scanned < maxNodes) {
            val (node, depth) = queue.removeFirst()
            scanned += 1
            if (!node.isVisibleToUser) continue
            normalise(node.text)?.let(parts::add)
            normalise(node.contentDescription)?.let(parts::add)
            if (depth < maxDepth) {
                for (i in 0 until node.childCount()) node.childAt(i)?.let { queue.add(it to depth + 1) }
            }
        }
        if (parts.isEmpty()) return null
        return Integer.toHexString(parts.joinToString("\u0001").hashCode())
    }

    internal fun normalise(value: CharSequence?): String? {
        if (value == null) return null
        val cleaned = value.toString().lowercase()
            .replace(Regex("[0-9.,:%]+"), "")
            .replace(Regex("\\s+"), " ")
            .trim()
        if (cleaned.length < 3 || cleaned.length > 160) return null
        if (cleaned in CHROME_LABELS) return null
        return cleaned
    }
}

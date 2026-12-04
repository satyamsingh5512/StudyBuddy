package `in`.satym.studybuddy.guard

import android.app.Activity
import android.content.Intent
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.Toast
import `in`.satym.studybuddy.guard.GuardUi.dp
import `in`.satym.studybuddy.shortsblock.ReelSwipeLimiter
import `in`.satym.studybuddy.shortsblock.ShortsBlock
import `in`.satym.studybuddy.shortsblock.ShortsBlockConfig
import java.text.DateFormat
import java.util.Date
import java.util.Locale
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors

/**
 * Scroll Guard's home: today's numbers and every guard control on one native screen.
 *
 * Reachable from the "Settings" button on StudyGuard's entry in Android's accessibility
 * list and from the StudyBuddy launcher icon's long-press shortcut, so it works without
 * the web app.
 *
 * Strict mode is honoured here exactly as it is in the plugin: while it is active, any
 * change that would *loosen* a protection is refused with a short explanation, and only
 * tightening goes through. A native settings screen that ignored strict mode would be
 * the bypass strict mode exists to prevent.
 */
class GuardSettingsActivity : Activity() {

    private val executor: ExecutorService = Executors.newSingleThreadExecutor()
    private val handler = Handler(Looper.getMainLooper())

    private lateinit var content: LinearLayout
    private var config = ShortsBlockConfig()
    private var guard = GuardSettings()
    private var focusActive = false
    private var strictActive = false
    private var loaded = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.statusBarColor = GuardUi.BG
        window.navigationBarColor = GuardUi.BG
        val scroll = ScrollView(this).apply {
            setBackgroundColor(GuardUi.BG)
            isFillViewport = true
        }
        content = GuardUi.vertical(this).apply {
            val pad = dp(18)
            setPadding(pad, dp(28), pad, dp(36))
        }
        scroll.addView(content, ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
        setContentView(scroll)
        render()
    }

    override fun onResume() {
        super.onResume()
        // Accessibility, notification access, focus and strict mode can all change while
        // this screen is in the background, so the device is re-read every time.
        reload()
    }

    override fun onDestroy() {
        executor.shutdownNow()
        handler.removeCallbacksAndMessages(null)
        super.onDestroy()
    }

    private fun reload() {
        executor.execute {
            val snapshot = GuardFocus.snapshot(applicationContext)
            val freshConfig = ShortsBlock.config(applicationContext)
            val freshGuard = GuardStore.settings(applicationContext)
            handler.post {
                if (isFinishing) return@post
                focusActive = snapshot.focusActive
                strictActive = snapshot.strictActive
                config = freshConfig
                guard = freshGuard
                loaded = true
                render()
            }
        }
    }

    // ------------------------------------------------------------------ writes

    /**
     * Apply a change unless strict mode forbids it. [loosens] says whether the change
     * weakens a protection; only those are refused.
     */
    private fun change(loosens: Boolean, apply: () -> Unit) {
        if (loosens && strictActive) {
            Toast.makeText(this, "Strict mode is on. Protections can be tightened, not loosened.", Toast.LENGTH_LONG).show()
            render()
            return
        }
        apply()
        render()
    }

    private fun updateConfig(loosens: Boolean, next: ShortsBlockConfig) = change(loosens) {
        config = next
        ShortsBlock.setConfig(this, next)
    }

    private fun updateGuard(loosens: Boolean, next: GuardSettings) = change(loosens) {
        guard = next
        GuardStore.setSettings(this, next)
    }

    // ------------------------------------------------------------------ render

    private fun render() {
        content.removeAllViews()
        renderHeader()
        if (!loaded) {
            content.addView(GuardUi.text(this, "Loading…", 14f, GuardUi.MUTED), GuardUi.matchWrap(24, this))
            return
        }
        renderToday()
        renderTargets()
        renderResponse()
        renderLimits()
        renderHabits()
        renderNotifications()
        renderPause()
        content.addView(
            GuardUi.text(
                this,
                "Everything Scroll Guard sees stays on this phone. It counts videos and minutes; it never stores what you watched, who posted it or what your notifications said.",
                12f,
                GuardUi.MUTED
            ),
            GuardUi.matchWrap(24, this)
        )
    }

    private fun renderHeader() {
        content.addView(GuardUi.text(this, "Scroll Guard", 30f, GuardUi.TEXT, bold = true))
        content.addView(
            GuardUi.text(this, "Short videos and endless feeds, on your terms.", 15f, GuardUi.MUTED),
            GuardUi.matchWrap(4, this)
        )
        val chips = GuardUi.horizontal(this)
        val serviceOn = ShortsBlock.isServiceEnabled(this)
        chips.addView(GuardUi.chip(this, if (serviceOn) "ACTIVE" else "OFF", if (serviceOn) GuardUi.GOOD else GuardUi.WARN))
        if (focusActive) chips.addView(GuardUi.chip(this, "FOCUS SESSION", GuardUi.ACCENT), chipSpacing())
        if (strictActive) chips.addView(GuardUi.chip(this, "STRICT MODE", GuardUi.DANGER), chipSpacing())
        content.addView(chips, GuardUi.matchWrap(14, this))

        if (!serviceOn) {
            val card = GuardUi.card(this, raised = true)
            card.addView(GuardUi.text(this, "Turn on StudyGuard", 17f, GuardUi.TEXT, bold = true))
            card.addView(
                GuardUi.text(
                    this,
                    "Scroll Guard runs inside StudyBuddy's accessibility service. In the list that opens, choose StudyGuard and switch it on.",
                    14f,
                    GuardUi.MUTED
                ),
                GuardUi.matchWrap(6, this)
            )
            val open = GuardUi.primaryButton(this, "Open accessibility settings")
            open.setOnClickListener { runCatching { startActivity(ShortsBlock.accessibilitySettingsIntent()) } }
            card.addView(open, GuardUi.matchWrap(14, this))
            content.addView(card, GuardUi.matchWrap(16, this))
        }
        if (focusActive && loaded) {
            content.addView(
                GuardUi.text(this, "A focus session is running, so feeds close outright whatever is set below.", 13f, GuardUi.ACCENT),
                GuardUi.matchWrap(12, this)
            )
        }
    }

    private fun chipSpacing() = LinearLayout.LayoutParams(
        ViewGroup.LayoutParams.WRAP_CONTENT,
        ViewGroup.LayoutParams.WRAP_CONTENT
    ).apply { marginStart = dp(8) }

    private fun renderToday() {
        content.addView(GuardUi.sectionTitle(this, "Today"))
        val card = GuardUi.card(this)
        val today = GuardStore.today(this)
        val videos = ReelSwipeLimiter.todayCount(this).coerceAtLeast(today.reels)
        val (blocked, seconds) = ShortsBlock.todayStats(this)
        val row1 = GuardUi.horizontal(this)
        row1.addView(GuardUi.statTile(this, videos.toString(), "short videos"), tile(0))
        row1.addView(GuardUi.statTile(this, "${seconds / 60}m", "watching them"), tile(10))
        val row2 = GuardUi.horizontal(this)
        row2.addView(GuardUi.statTile(this, (today.closedFromPause + blocked).toString(), "times stopped", GuardUi.GOOD), tile(0))
        row2.addView(GuardUi.statTile(this, today.notificationsHeld.toString(), "notifications held"), tile(10))
        card.addView(row1)
        card.addView(row2, GuardUi.matchWrap(10, this))

        // A week of videos as a small bar strip. The tallest day sets the scale.
        val week = GuardStore.week(this)
        val peak = week.maxOf { it.reels }.coerceAtLeast(1)
        val bars = GuardUi.horizontal(this).apply { gravity = Gravity.BOTTOM }
        val dayFormat = java.text.SimpleDateFormat("EEEEE", Locale.getDefault())
        val keyFormat = java.text.SimpleDateFormat("yyyy-MM-dd", Locale.US)
        week.forEachIndexed { index, day ->
            val column = GuardUi.vertical(this).apply { gravity = Gravity.CENTER_HORIZONTAL or Gravity.BOTTOM }
            val height = dp(6) + (dp(54) * day.reels / peak)
            val isToday = index == week.lastIndex
            column.addView(
                View(this).apply {
                    background = GuardUi.rounded(this@GuardSettingsActivity, if (isToday) GuardUi.ACCENT else GuardUi.STROKE, 6)
                    contentDescription = "${day.date}: ${day.reels} short videos"
                },
                LinearLayout.LayoutParams(dp(18), height)
            )
            val label = runCatching { dayFormat.format(keyFormat.parse(day.date) ?: Date()) }.getOrDefault("")
            column.addView(GuardUi.text(this, label, 11f, GuardUi.MUTED).apply { gravity = Gravity.CENTER })
            bars.addView(column, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        }
        card.addView(GuardUi.text(this, "Short videos this week", 13f, GuardUi.MUTED), GuardUi.matchWrap(18, this))
        card.addView(bars, GuardUi.matchWrap(8, this))
        content.addView(card)
    }

    private fun tile(startMarginDp: Int) = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f).apply {
        marginStart = dp(startMarginDp)
    }

    private fun renderTargets() {
        content.addView(GuardUi.sectionTitle(this, "What to guard"))
        val card = GuardUi.card(this)
        fun platform(title: String, subtitle: String, value: Boolean, next: (Boolean) -> ShortsBlockConfig) {
            card.addView(GuardUi.switchRow(this, title, subtitle, value) { on -> updateConfig(loosens = !on, next = next(on)) })
        }
        platform("YouTube Shorts", "The Shorts player and the Shorts tab", config.youtubeEnabled) { config.copy(youtubeEnabled = it) }
        platform("Instagram Reels", "The Reels viewer and the Reels tab", config.instagramEnabled) { config.copy(instagramEnabled = it) }
        platform("Facebook Reels", "Reels inside the Facebook app", config.facebookEnabled) { config.copy(facebookEnabled = it) }
        platform("Snapchat Spotlight", "The Spotlight feed", config.snapchatEnabled) { config.copy(snapchatEnabled = it) }
        platform("Short videos in browsers", "youtube.com/shorts, instagram.com/reels and similar", config.blockInBrowsers) { config.copy(blockInBrowsers = it) }
        platform("TikTok", "The whole app, since all of it is a short-video feed", config.blockTikTok) { config.copy(blockTikTok = it) }
        content.addView(card)
    }

    private fun renderResponse() {
        content.addView(GuardUi.sectionTitle(this, "When a feed opens"))
        val card = GuardUi.card(this)
        val levels = GuardDifficulty.values()
        card.addView(
            GuardUi.segmented(this, levels.map { it.label }, guard.difficulty.ordinal) { index ->
                val next = levels[index]
                updateGuard(loosens = next.ordinal < guard.difficulty.ordinal, next = guard.copy(difficulty = next))
            }
        )
        card.addView(GuardUi.text(this, guard.difficulty.summary, 14f, GuardUi.MUTED), GuardUi.matchWrap(12, this))
        if (guard.difficulty != GuardDifficulty.HARDCORE) {
            card.addView(
                GuardUi.text(
                    this,
                    "Instead of closing the feed, a calm pause appears over it. Breathe, see today's numbers, then decide.",
                    13f,
                    GuardUi.MUTED
                ),
                GuardUi.matchWrap(6, this)
            )
        }
        content.addView(card)
    }

    private fun renderLimits() {
        content.addView(GuardUi.sectionTitle(this, "Daily limits"))
        val card = GuardUi.card(this)
        val reelSteps = listOf(0, 5, 10, 15, 20, 30, 40, 50, 75, 100, 150, 200)
        val reelIndex = reelSteps.indexOfFirst { it >= config.swipeLimit }.let { if (it < 0) reelSteps.lastIndex else it }
        card.addView(
            GuardUi.stepper(
                this,
                "Videos per day",
                "After this many, feeds close for the rest of the day",
                if (config.swipeLimit == 0) "Off" else config.swipeLimit.toString(),
                onMinus = {
                    val next = reelSteps[(reelIndex - 1).coerceAtLeast(0)]
                    // Lowering a limit tightens it, except dropping to 0, which switches it off.
                    updateConfig(loosens = next == 0 && config.swipeLimit != 0, next = config.copy(swipeLimit = next))
                },
                onPlus = {
                    val next = reelSteps[(reelIndex + 1).coerceAtMost(reelSteps.lastIndex)]
                    updateConfig(loosens = config.swipeLimit != 0, next = config.copy(swipeLimit = next))
                }
            )
        )
        card.addView(GuardUi.divider(this))
        val allowanceSteps = listOf(0, 5, 10, 15, 20, 30, 45, 60, 90, 120)
        val allowanceIndex = allowanceSteps.indexOfFirst { it >= config.dailyAllowanceMinutes }
            .let { if (it < 0) allowanceSteps.lastIndex else it }
        card.addView(
            GuardUi.stepper(
                this,
                "Free minutes per day",
                "Short videos play untouched until these run out",
                if (config.dailyAllowanceMinutes == 0) "None" else "${config.dailyAllowanceMinutes}m",
                onMinus = {
                    val next = allowanceSteps[(allowanceIndex - 1).coerceAtLeast(0)]
                    updateConfig(loosens = false, next = config.copy(dailyAllowanceMinutes = next))
                },
                onPlus = {
                    val next = allowanceSteps[(allowanceIndex + 1).coerceAtMost(allowanceSteps.lastIndex)]
                    updateConfig(loosens = next > config.dailyAllowanceMinutes, next = config.copy(dailyAllowanceMinutes = next))
                }
            )
        )
        content.addView(card)
    }

    private fun renderHabits() {
        content.addView(GuardUi.sectionTitle(this, "Habits"))
        val card = GuardUi.card(this)
        card.addView(
            GuardUi.switchRow(
                this,
                "Doomscroll check",
                "A pause after ${guard.difficulty.doomscrollMinutes} minutes of near-constant scrolling in any feed app",
                guard.doomscrollCheck
            ) { on -> updateGuard(loosens = !on, next = guard.copy(doomscrollCheck = on)) }
        )
        card.addView(
            GuardUi.switchRow(
                this,
                "Ask how long first",
                "Opening Instagram, YouTube, X and other feed apps asks how many minutes you want",
                guard.intentPrompt
            ) { on -> updateGuard(loosens = !on, next = guard.copy(intentPrompt = on)) }
        )
        card.addView(
            GuardUi.switchRow(
                this,
                "Let shared reels play",
                "One reel sent in a chat or DM plays; the next swipe is guarded",
                guard.allowSharedReels
            ) { on -> updateGuard(loosens = on, next = guard.copy(allowSharedReels = on)) }
        )
        card.addView(
            GuardUi.switchRow(
                this,
                "Only during focus sessions",
                "Leave feeds alone outside a running session",
                config.onlyDuringFocus
            ) { on -> updateConfig(loosens = on, next = config.copy(onlyDuringFocus = on)) }
        )
        card.addView(
            GuardUi.switchRow(this, "Vibrate on pause", null, guard.vibrate) { on ->
                updateGuard(loosens = false, next = guard.copy(vibrate = on))
            }
        )
        content.addView(card)
    }

    private fun renderNotifications() {
        content.addView(GuardUi.sectionTitle(this, "Focus notifications"))
        val card = GuardUi.card(this)
        card.addView(
            GuardUi.switchRow(
                this,
                "Hold feed-app notifications",
                "During a focus session they wait, then return on their own",
                guard.notificationGuard
            ) { on -> updateGuard(loosens = !on, next = guard.copy(notificationGuard = on)) }
        )
        if (guard.notificationGuard) {
            card.addView(
                GuardUi.switchRow(
                    this,
                    "Messaging apps too",
                    "WhatsApp, Telegram, Messages, Discord and similar",
                    guard.guardMessagingNotifications
                ) { on -> updateGuard(loosens = !on, next = guard.copy(guardMessagingNotifications = on)) }
            )
            if (!NotificationGuardService.isAccessGranted(this)) {
                card.addView(
                    GuardUi.text(
                        this,
                        "Needs notification access. In the list that opens, allow StudyBuddy.",
                        13f,
                        GuardUi.WARN
                    ),
                    GuardUi.matchWrap(10, this)
                )
                val grant = GuardUi.primaryButton(this, "Allow notification access")
                grant.setOnClickListener { runCatching { startActivity(NotificationGuardService.accessSettingsIntent()) } }
                card.addView(grant, GuardUi.matchWrap(10, this))
            }
        }
        content.addView(card)
    }

    private fun renderPause() {
        content.addView(GuardUi.sectionTitle(this, "Take a break from the guard"))
        val card = GuardUi.card(this)
        val pausedUntil = GuardStore.pausedUntilMs(this)
        if (pausedUntil > System.currentTimeMillis()) {
            val time = DateFormat.getTimeInstance(DateFormat.SHORT).format(Date(pausedUntil))
            card.addView(GuardUi.text(this, "Paused until $time", 17f, GuardUi.WARN, bold = true))
            val resume = GuardUi.primaryButton(this, "Resume now")
            resume.setOnClickListener {
                GuardStore.resume(this)
                render()
            }
            card.addView(resume, GuardUi.matchWrap(12, this))
            content.addView(card)
            return
        }
        val used = GuardStore.today(this).guardPauses
        val allowed = GuardPolicy.canPause(guard.difficulty, used, focusActive, strictActive)
        val left = (guard.difficulty.pausesPerDay - used).coerceAtLeast(0)
        val note = when {
            focusActive -> "Not available during a focus session."
            strictActive -> "Not available while strict mode is on."
            guard.difficulty.pausesPerDay == 0 -> "${guard.difficulty.label} has no pauses."
            left == 0 -> "No pauses left today."
            else -> "$left of ${guard.difficulty.pausesPerDay} pauses left today. Focus sessions still close feeds."
        }
        card.addView(GuardUi.text(this, note, 13f, GuardUi.MUTED))
        val row = GuardUi.horizontal(this)
        listOf(15 to "15 min", 30 to "30 min", 60 to "1 hour").forEachIndexed { index, (minutes, label) ->
            val button = GuardUi.secondaryButton(this, label)
            GuardUi.setEnabled(button, allowed)
            button.setOnClickListener {
                GuardStore.pause(this, minutes)
                render()
            }
            row.addView(button, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f).apply {
                if (index > 0) marginStart = dp(8)
            })
        }
        card.addView(row, GuardUi.matchWrap(12, this))
        content.addView(card)
    }

    companion object {
        fun intent(activity: Activity): Intent = Intent(activity, GuardSettingsActivity::class.java)
    }
}

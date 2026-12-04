package `in`.satym.studybuddy.guard

import android.animation.ValueAnimator
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.graphics.Canvas
import android.graphics.Paint
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.VibrationEffect
import android.os.Vibrator
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.animation.AccelerateDecelerateInterpolator
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ScrollView
import `in`.satym.studybuddy.MainActivity
import `in`.satym.studybuddy.guard.GuardUi.dp
import `in`.satym.studybuddy.shortsblock.ReelSwipeLimiter
import `in`.satym.studybuddy.shortsblock.ShortsBlock

/**
 * The mindful pause: shown over a feed instead of slamming it shut.
 *
 * The feed stays where it was underneath. The user breathes with the ring for the
 * level's wait time, sees a factual line about what the day has looked like, and then
 * chooses. Closing goes to the home screen; continuing records a short extension and
 * simply finishes this activity, so the feed resumes exactly where it was.
 *
 * The copy states numbers and asks a question. It does not scold: shame makes people
 * switch the guard off, and a guard that is off helps no one.
 */
class MindfulPauseActivity : Activity() {

    private val handler = Handler(Looper.getMainLooper())
    private var breathing: ValueAnimator? = null
    private var decided = false
    private lateinit var targetPackage: String
    private lateinit var reason: PauseReason

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        targetPackage = intent.getStringExtra(EXTRA_PACKAGE) ?: run { finish(); return }
        reason = PauseReason.parse(intent.getStringExtra(EXTRA_REASON))
        val canContinue = intent.getBooleanExtra(EXTRA_CAN_CONTINUE, false)
        val appName = intent.getStringExtra(EXTRA_APP_LABEL) ?: GuardApps.label(targetPackage)
        val detailMinutes = intent.getIntExtra(EXTRA_MINUTES, 0)
        val settings = GuardStore.settings(this)
        val difficulty = settings.difficulty
        val waitSeconds = intent.getIntExtra(EXTRA_WAIT_SECONDS, difficulty.waitSeconds).coerceIn(0, 60)

        window.statusBarColor = GuardUi.BG
        window.navigationBarColor = GuardUi.BG

        val root = FrameLayout(this).apply { setBackgroundColor(GuardUi.BG) }
        val scroll = ScrollView(this).apply { isFillViewport = true }
        val column = GuardUi.vertical(this).apply {
            gravity = Gravity.CENTER_HORIZONTAL
            val pad = dp(24)
            setPadding(pad, dp(48), pad, dp(28))
        }
        scroll.addView(column, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
        root.addView(scroll)

        column.addView(GuardUi.chip(this, "SCROLL GUARD · ${difficulty.label.uppercase()}", GuardUi.ACCENT))

        val ring = BreathingRing(this)
        column.addView(ring, LinearLayout.LayoutParams(dp(220), dp(220)).apply { topMargin = dp(28) })
        val breathLabel = GuardUi.text(this, "Breathe in", 15f, GuardUi.MUTED).apply { gravity = Gravity.CENTER }
        column.addView(breathLabel, GuardUi.matchWrap(8, this))

        val (headline, body) = copyFor(appName, detailMinutes)
        column.addView(
            GuardUi.text(this, headline, 26f, GuardUi.TEXT, bold = true).apply { gravity = Gravity.CENTER },
            GuardUi.matchWrap(28, this)
        )
        column.addView(
            GuardUi.text(this, body, 15f, GuardUi.MUTED).apply { gravity = Gravity.CENTER },
            GuardUi.matchWrap(10, this)
        )

        // Today's numbers, so the question is asked against facts.
        val stats = GuardUi.horizontal(this)
        val today = GuardStore.today(this)
        val reels = ReelSwipeLimiter.todayCount(this).coerceAtLeast(today.reels)
        val shortsMinutes = (ShortsBlock.todayStats(this).second / 60L).toInt()
        stats.addView(GuardUi.statTile(this, reels.toString(), "videos today"), weighted(0))
        stats.addView(GuardUi.statTile(this, "${shortsMinutes}m", "in short videos"), weighted(10))
        stats.addView(GuardUi.statTile(this, today.closedFromPause.toString(), "times you stopped", GuardUi.GOOD), weighted(10))
        column.addView(stats, GuardUi.matchWrap(24, this))

        val close = GuardUi.primaryButton(this, "Close $appName")
        close.setOnClickListener { closeTarget() }
        column.addView(close, GuardUi.matchWrap(28, this))

        val continueLeft = difficulty.dailyContinues - today.continues
        if (canContinue) {
            val grace = difficulty.graceMinutes
            val label = "Continue for $grace min"
            val continueButton = GuardUi.secondaryButton(this, if (waitSeconds > 0) "$label · ${waitSeconds}s" else label)
            GuardUi.setEnabled(continueButton, waitSeconds == 0)
            continueButton.setOnClickListener { continueTarget(grace) }
            column.addView(continueButton, GuardUi.matchWrap(10, this))
            var remaining = waitSeconds
            val tick = object : Runnable {
                override fun run() {
                    remaining -= 1
                    if (remaining <= 0) {
                        continueButton.text = label
                        GuardUi.setEnabled(continueButton, true)
                    } else {
                        continueButton.text = "$label · ${remaining}s"
                        handler.postDelayed(this, 1_000L)
                    }
                }
            }
            if (waitSeconds > 0) handler.postDelayed(tick, 1_000L)
            column.addView(
                GuardUi.text(this, "$continueLeft of ${difficulty.dailyContinues} extensions left today", 12f, GuardUi.MUTED)
                    .apply { gravity = Gravity.CENTER },
                GuardUi.matchWrap(8, this)
            )
        } else {
            val why = when {
                !difficulty.allowsContinue -> "${difficulty.label} closes feeds without extensions."
                continueLeft <= 0 -> "You've used today's extensions. They reset at midnight."
                else -> "Strict mode is on, so extensions are switched off."
            }
            column.addView(
                GuardUi.text(this, why, 13f, GuardUi.MUTED).apply { gravity = Gravity.CENTER },
                GuardUi.matchWrap(12, this)
            )
        }

        val study = GuardUi.quietButton(this, "Open StudyBuddy instead")
        study.setOnClickListener {
            decided = true
            GuardStore.recordClosedFromPause(this)
            startActivity(Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP))
            finish()
        }
        column.addView(study, GuardUi.matchWrap(6, this))

        setContentView(root)

        var previous = 0f
        breathing = ValueAnimator.ofFloat(0f, 1f).apply {
            duration = BREATH_MS
            repeatMode = ValueAnimator.REVERSE
            repeatCount = ValueAnimator.INFINITE
            interpolator = AccelerateDecelerateInterpolator()
            addUpdateListener {
                val value = it.animatedValue as Float
                ring.progress = value
                // The ring grows on the in-breath and shrinks on the out-breath.
                if (value != previous) breathLabel.text = if (value > previous) "Breathe in" else "Breathe out"
                previous = value
            }
            start()
        }

        if (settings.vibrate) vibrateOnce()
    }

    private fun weighted(startMarginDp: Int) = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f).apply {
        marginStart = dp(startMarginDp)
    }

    private fun copyFor(appName: String, minutes: Int): Pair<String, String> = when (reason) {
        PauseReason.REELS -> "Pause for a breath" to
            "${GuardApps.feedLabel(targetPackage).replaceFirstChar { it.uppercase() }} on $appName are built to keep you swiping. Is this what you want right now?"
        PauseReason.DOOMSCROLL -> "$minutes minutes of scrolling" to
            "You've been scrolling $appName without much of a break. Still the plan?"
        PauseReason.TIME_UP -> "Your $minutes minutes are up" to
            "You said you'd spend $minutes minutes on $appName. That time has passed."
    }

    private fun closeTarget() {
        if (decided) return
        decided = true
        GuardStore.recordClosedFromPause(this)
        if (reason == PauseReason.TIME_UP) GuardStore.clearIntent(this, targetPackage)
        goHome(this)
        finish()
    }

    private fun continueTarget(graceMinutes: Int) {
        if (decided) return
        decided = true
        GuardStore.grant(this, targetPackage, graceMinutes)
        if (reason == PauseReason.TIME_UP) GuardStore.extendIntent(this, targetPackage, graceMinutes)
        finish()
    }

    @Deprecated("Back closes the feed: leaving the pause must not be a silent way past it.")
    override fun onBackPressed() {
        closeTarget()
    }

    override fun onDestroy() {
        breathing?.cancel()
        handler.removeCallbacksAndMessages(null)
        super.onDestroy()
    }

    private fun vibrateOnce() {
        runCatching {
            @Suppress("DEPRECATION")
            val vibrator = getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator ?: return
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                vibrator.vibrate(VibrationEffect.createOneShot(40L, VibrationEffect.DEFAULT_AMPLITUDE))
            } else {
                @Suppress("DEPRECATION")
                vibrator.vibrate(40L)
            }
        }
    }

    /** Two concentric circles that swell and settle with the breath. */
    private class BreathingRing(context: Context) : View(context) {
        var progress = 0f
            set(value) {
                field = value
                invalidate()
            }
        private val halo = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = GuardUi.ACCENT_SOFT }
        private val core = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = GuardUi.ACCENT }
        private val ring = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            style = Paint.Style.STROKE
            strokeWidth = context.resources.displayMetrics.density * 2f
            color = GuardUi.ACCENT
            alpha = 120
        }

        override fun onDraw(canvas: Canvas) {
            val cx = width / 2f
            val cy = height / 2f
            val max = minOf(width, height) / 2f
            val haloRadius = max * (0.55f + 0.45f * progress)
            canvas.drawCircle(cx, cy, haloRadius, halo)
            canvas.drawCircle(cx, cy, haloRadius, ring)
            canvas.drawCircle(cx, cy, max * (0.22f + 0.12f * progress), core)
        }
    }

    companion object {
        private const val BREATH_MS = 4_000L
        private const val EXTRA_PACKAGE = "package"
        private const val EXTRA_REASON = "reason"
        private const val EXTRA_CAN_CONTINUE = "canContinue"
        private const val EXTRA_APP_LABEL = "appLabel"
        private const val EXTRA_MINUTES = "minutes"
        private const val EXTRA_WAIT_SECONDS = "waitSeconds"

        fun launch(
            context: Context,
            packageName: String,
            appLabel: String,
            reason: PauseReason,
            canContinue: Boolean,
            minutes: Int = 0
        ) {
            GuardStore.recordPauseShown(context, reason)
            val intent = Intent(context, MindfulPauseActivity::class.java).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_NO_ANIMATION)
                putExtra(EXTRA_PACKAGE, packageName)
                putExtra(EXTRA_REASON, reason.name)
                putExtra(EXTRA_CAN_CONTINUE, canContinue)
                putExtra(EXTRA_APP_LABEL, appLabel)
                putExtra(EXTRA_MINUTES, minutes)
            }
            context.startActivity(intent)
        }

        /** Send the user to the home screen, which is how an Activity "closes" another app. */
        fun goHome(context: Context) {
            runCatching {
                context.startActivity(
                    Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                )
            }
        }
    }
}

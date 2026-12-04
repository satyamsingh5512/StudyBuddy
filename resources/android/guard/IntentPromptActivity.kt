package `in`.satym.studybuddy.guard

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.view.Gravity
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.LinearLayout
import `in`.satym.studybuddy.guard.GuardUi.dp

/**
 * Asked when a feed app is opened: how long is this visit meant to be?
 *
 * Naming a number up front turns an open-ended visit into a decision, and gives the
 * guard something honest to hold the user to later — "your 10 minutes are up" is a
 * reminder of their own choice rather than a rule imposed on them. Choosing a time
 * finishes this sheet and the app carries on underneath; "not now" goes home.
 */
class IntentPromptActivity : Activity() {

    private var decided = false
    private lateinit var targetPackage: String

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        targetPackage = intent.getStringExtra(EXTRA_PACKAGE) ?: run { finish(); return }
        val appName = intent.getStringExtra(EXTRA_APP_LABEL) ?: GuardApps.label(targetPackage)

        val scrim = FrameLayout(this).apply { setBackgroundColor(0xB30E1116.toInt()) }
        val sheet = GuardUi.vertical(this).apply {
            background = GuardUi.rounded(this@IntentPromptActivity, GuardUi.CARD, 28, GuardUi.STROKE)
            val pad = dp(22)
            setPadding(pad, dp(24), pad, dp(20))
        }
        scrim.addView(
            sheet,
            FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM).apply {
                val margin = dp(12)
                setMargins(margin, margin, margin, margin)
            }
        )

        sheet.addView(GuardUi.chip(this, "SCROLL GUARD", GuardUi.ACCENT))
        sheet.addView(GuardUi.text(this, "How long do you want on $appName?", 22f, GuardUi.TEXT, bold = true), GuardUi.matchWrap(14, this))
        sheet.addView(
            GuardUi.text(this, "Pick a time. When it's up, StudyBuddy will check in.", 14f, GuardUi.MUTED),
            GuardUi.matchWrap(6, this)
        )

        val firstRow = GuardUi.horizontal(this)
        val secondRow = GuardUi.horizontal(this)
        CHOICES.forEachIndexed { index, (minutes, label) ->
            val button = GuardUi.secondaryButton(this, label)
            button.setOnClickListener { choose(minutes) }
            val params = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f).apply {
                if (index % 3 != 0) marginStart = dp(8)
            }
            (if (index < 3) firstRow else secondRow).addView(button, params)
        }
        sheet.addView(firstRow, GuardUi.matchWrap(18, this))
        sheet.addView(secondRow, GuardUi.matchWrap(8, this))

        val notNow = GuardUi.primaryButton(this, "Not now — close $appName")
        notNow.setOnClickListener { closeTarget() }
        sheet.addView(notNow, GuardUi.matchWrap(16, this))

        setContentView(scrim)
    }

    private fun choose(minutes: Int) {
        if (decided) return
        decided = true
        GuardStore.setIntent(this, targetPackage, minutes)
        finish()
    }

    private fun closeTarget() {
        if (decided) return
        decided = true
        MindfulPauseActivity.goHome(this)
        finish()
    }

    @Deprecated("Back closes the app: dismissing the question must not skip it.")
    override fun onBackPressed() {
        closeTarget()
    }

    companion object {
        private const val EXTRA_PACKAGE = "package"
        private const val EXTRA_APP_LABEL = "appLabel"

        private val CHOICES = listOf(
            2 to "2 min",
            5 to "5 min",
            10 to "10 min",
            15 to "15 min",
            20 to "20 min",
            30 to "30 min"
        )

        fun launch(context: Context, packageName: String, appLabel: String) {
            GuardStore.markPrompted(context, packageName)
            context.startActivity(
                Intent(context, IntentPromptActivity::class.java).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_NO_ANIMATION)
                    putExtra(EXTRA_PACKAGE, packageName)
                    putExtra(EXTRA_APP_LABEL, appLabel)
                }
            )
        }
    }
}

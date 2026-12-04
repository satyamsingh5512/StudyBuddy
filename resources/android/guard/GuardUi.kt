package `in`.satym.studybuddy.guard

import android.content.Context
import android.content.res.ColorStateList
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.RippleDrawable
import android.os.Build
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.Button
import android.widget.LinearLayout
import android.widget.Switch
import android.widget.TextView

/**
 * StudyBuddy's own visual language for the native guard screens: a calm dark surface,
 * one periwinkle accent, generous spacing and large tap targets. Views are built in code
 * so the guard ships without layout XML; every literal colour is here so the palette has
 * one source of truth.
 */
internal object GuardUi {
    const val BG = 0xFF0E1116.toInt()
    const val CARD = 0xFF171B22.toInt()
    const val CARD_RAISED = 0xFF1F2530.toInt()
    const val STROKE = 0xFF2A313D.toInt()
    const val TEXT = 0xFFF3F5F8.toInt()
    const val MUTED = 0xFF9AA4B2.toInt()
    const val ACCENT = 0xFF8EA6FF.toInt()
    const val ACCENT_INK = 0xFF0E1116.toInt()
    const val ACCENT_SOFT = 0x298EA6FF
    const val GOOD = 0xFF5AD6A8.toInt()
    const val WARN = 0xFFFFC27A.toInt()
    const val DANGER = 0xFFFF8A8A.toInt()

    fun Context.dp(value: Int): Int = TypedValue.applyDimension(
        TypedValue.COMPLEX_UNIT_DIP, value.toFloat(), resources.displayMetrics
    ).toInt()

    fun rounded(context: Context, color: Int, radiusDp: Int, strokeColor: Int? = null): GradientDrawable =
        GradientDrawable().apply {
            shape = GradientDrawable.RECTANGLE
            cornerRadius = context.dp(radiusDp).toFloat()
            setColor(color)
            if (strokeColor != null) setStroke(context.dp(1), strokeColor)
        }

    fun text(context: Context, value: CharSequence, sizeSp: Float, color: Int = TEXT, bold: Boolean = false): TextView =
        TextView(context).apply {
            text = value
            setTextColor(color)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, sizeSp)
            if (bold) typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
            setLineSpacing(0f, 1.15f)
        }

    fun vertical(context: Context): LinearLayout = LinearLayout(context).apply { orientation = LinearLayout.VERTICAL }

    fun horizontal(context: Context): LinearLayout = LinearLayout(context).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER_VERTICAL
    }

    fun matchWrap(topMarginDp: Int = 0, context: Context): LinearLayout.LayoutParams =
        LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
            topMargin = context.dp(topMarginDp)
        }

    fun card(context: Context, raised: Boolean = false): LinearLayout = vertical(context).apply {
        background = rounded(context, if (raised) CARD_RAISED else CARD, 20, STROKE)
        val pad = context.dp(18)
        setPadding(pad, pad, pad, pad)
    }

    private fun button(context: Context, label: String, fill: Int, ink: Int, stroke: Int?): Button =
        Button(context).apply {
            text = label
            isAllCaps = false
            setTextColor(ink)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 16f)
            typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
            minHeight = context.dp(52)
            minimumHeight = context.dp(52)
            stateListAnimator = null
            val shape = rounded(context, fill, 16, stroke)
            background = RippleDrawable(ColorStateList.valueOf(0x33FFFFFF), shape, null)
        }

    fun primaryButton(context: Context, label: String): Button = button(context, label, ACCENT, ACCENT_INK, null)

    fun secondaryButton(context: Context, label: String): Button = button(context, label, CARD_RAISED, TEXT, STROKE)

    fun quietButton(context: Context, label: String): Button = button(context, label, 0x00000000, MUTED, null)

    /** Dim a button and stop it responding, without removing it from the layout. */
    fun setEnabled(button: Button, enabled: Boolean) {
        button.isEnabled = enabled
        button.alpha = if (enabled) 1f else 0.4f
    }

    fun sectionTitle(context: Context, value: String): TextView =
        text(context, value.uppercase(), 12f, MUTED, bold = true).apply {
            letterSpacing = 0.08f
            setPadding(context.dp(4), context.dp(22), 0, context.dp(8))
        }

    fun divider(context: Context): View = View(context).apply {
        setBackgroundColor(STROKE)
        layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, context.dp(1)).apply {
            topMargin = context.dp(14)
            bottomMargin = context.dp(14)
        }
    }

    /** A labelled switch row. The whole row is the tap target, not just the thumb. */
    fun switchRow(
        context: Context,
        title: String,
        subtitle: String?,
        checked: Boolean,
        onChange: (Boolean) -> Unit
    ): LinearLayout {
        val row = horizontal(context).apply { minimumHeight = context.dp(56) }
        val labels = vertical(context)
        labels.addView(text(context, title, 16f, TEXT, bold = true))
        if (subtitle != null) {
            labels.addView(text(context, subtitle, 13f, MUTED).apply { setPadding(0, context.dp(2), 0, 0) })
        }
        row.addView(labels, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        val toggle = Switch(context).apply {
            isChecked = checked
            contentDescription = title
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                val states = arrayOf(intArrayOf(android.R.attr.state_checked), intArrayOf())
                thumbTintList = ColorStateList(states, intArrayOf(ACCENT, MUTED))
                trackTintList = ColorStateList(states, intArrayOf(ACCENT_SOFT or 0x40000000, STROKE))
            }
        }
        toggle.setOnCheckedChangeListener { _, isChecked -> onChange(isChecked) }
        row.addView(toggle)
        row.setOnClickListener { toggle.toggle() }
        return row
    }

    /** A row of equally sized pills; the selected one is filled with the accent. */
    fun segmented(context: Context, options: List<String>, selected: Int, onSelect: (Int) -> Unit): LinearLayout {
        val row = horizontal(context).apply {
            background = rounded(context, CARD_RAISED, 14, STROKE)
            val pad = context.dp(4)
            setPadding(pad, pad, pad, pad)
        }
        options.forEachIndexed { index, label ->
            val isOn = index == selected
            val pill = text(context, label, 14f, if (isOn) ACCENT_INK else TEXT, bold = true).apply {
                gravity = Gravity.CENTER
                minHeight = context.dp(44)
                background = if (isOn) rounded(context, ACCENT, 11) else null
                isClickable = true
                contentDescription = if (isOn) "$label, selected" else label
                setOnClickListener { onSelect(index) }
            }
            row.addView(pill, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        }
        return row
    }

    /** "−  value  +" with the value formatted by the caller. */
    fun stepper(
        context: Context,
        title: String,
        subtitle: String?,
        valueLabel: String,
        onMinus: () -> Unit,
        onPlus: () -> Unit
    ): LinearLayout {
        val row = horizontal(context).apply { minimumHeight = context.dp(56) }
        val labels = vertical(context)
        labels.addView(text(context, title, 16f, TEXT, bold = true))
        if (subtitle != null) labels.addView(text(context, subtitle, 13f, MUTED))
        row.addView(labels, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        fun stepButton(label: String, description: String, action: () -> Unit) = text(context, label, 20f, TEXT, bold = true).apply {
            gravity = Gravity.CENTER
            background = rounded(context, CARD_RAISED, 12, STROKE)
            contentDescription = description
            isClickable = true
            setOnClickListener { action() }
        }
        val size = context.dp(42)
        row.addView(stepButton("−", "Decrease $title", onMinus), LinearLayout.LayoutParams(size, size))
        row.addView(
            text(context, valueLabel, 15f, TEXT, bold = true).apply {
                gravity = Gravity.CENTER
                minWidth = context.dp(64)
            }
        )
        row.addView(stepButton("+", "Increase $title", onPlus), LinearLayout.LayoutParams(size, size))
        return row
    }

    /** A small stat tile: large number over a short label. */
    fun statTile(context: Context, value: String, label: String, tint: Int = TEXT): LinearLayout =
        vertical(context).apply {
            background = rounded(context, CARD_RAISED, 16)
            val pad = context.dp(12)
            setPadding(pad, pad, pad, pad)
            addView(text(context, value, 22f, tint, bold = true))
            addView(text(context, label, 12f, MUTED))
        }

    fun chip(context: Context, label: String, color: Int): TextView = text(context, label, 12f, color, bold = true).apply {
        background = rounded(context, (color and 0x00FFFFFF) or 0x24000000, 999)
        setPadding(context.dp(10), context.dp(4), context.dp(10), context.dp(4))
    }
}

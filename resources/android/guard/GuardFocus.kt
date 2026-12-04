package `in`.satym.studybuddy.guard

import android.content.Context
import `in`.satym.studybuddy.digitaldiscipline.DigitalDisciplineDatabase
import `in`.satym.studybuddy.digitaldiscipline.DigitalDisciplinePreferences
import `in`.satym.studybuddy.digitaldiscipline.FocusSessionEntity
import `in`.satym.studybuddy.digitaldiscipline.FocusState
import `in`.satym.studybuddy.shortsblock.StrictGuard

/**
 * Focus and strict-mode state for Scroll Guard surfaces that are not the accessibility
 * service. Every function here touches DataStore or Room, so callers must be on a
 * background thread.
 */
object GuardFocus {

    data class Snapshot(
        val focusActive: Boolean,
        val strictActive: Boolean,
        val session: FocusSessionEntity?
    )

    fun snapshot(context: Context): Snapshot {
        val session = activeSession(context)
        val focusActive = session != null
        val strict = runCatching { StrictGuard.isActive(context, focusActive) }.getOrDefault(false)
        return Snapshot(focusActive, strict, session)
    }

    /** The running focus session, or null. Paused or configuring sessions do not count. */
    fun activeSession(context: Context): FocusSessionEntity? = runCatching {
        val userId = DigitalDisciplinePreferences(context).userId()
        if (userId.isNullOrBlank()) return@runCatching null
        val session = DigitalDisciplineDatabase.get(context).dao().activeFocus(userId) ?: return@runCatching null
        if (FocusState.valueOf(session.state) == FocusState.ACTIVE) session else null
    }.getOrNull()

    /**
     * Best estimate of how long the session still has to run, bounded to a sane range.
     * Used to snooze notifications until roughly the end of the session, so they come
     * back by themselves rather than being lost.
     */
    fun remainingMs(session: FocusSessionEntity, nowWallMs: Long = System.currentTimeMillis()): Long {
        val planned = session.configuredDurationMs
        if (planned <= 0L) return DEFAULT_HOLD_MS
        val elapsed = (nowWallMs - session.startedWallClockMs).coerceAtLeast(0L)
        return (planned - elapsed).coerceIn(MIN_HOLD_MS, MAX_HOLD_MS)
    }

    private const val MIN_HOLD_MS = 60_000L
    private const val DEFAULT_HOLD_MS = 25 * 60_000L
    private const val MAX_HOLD_MS = 3 * 60 * 60_000L
}

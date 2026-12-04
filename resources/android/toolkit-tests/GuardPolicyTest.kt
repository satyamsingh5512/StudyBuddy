package `in`.satym.studybuddy.toolkit

import `in`.satym.studybuddy.guard.GuardDecision
import `in`.satym.studybuddy.guard.GuardDifficulty
import `in`.satym.studybuddy.guard.GuardPolicy
import `in`.satym.studybuddy.guard.ReelFingerprint
import `in`.satym.studybuddy.guard.ReelTracker
import `in`.satym.studybuddy.guard.ScrollSession
import `in`.satym.studybuddy.guard.SharedReelGate
import `in`.satym.studybuddy.guard.ShortsFacts
import `in`.satym.studybuddy.shortsblock.AccessibilityNodeView
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Scroll Guard decisions, counted on the JVM against fake node trees. */
class GuardPolicyTest {

    private fun facts(
        focus: Boolean = false,
        strict: Boolean = false,
        difficulty: GuardDifficulty = GuardDifficulty.BALANCED,
        paused: Boolean = false,
        grant: Boolean = false,
        shared: Boolean = false,
        used: Int = 0
    ) = ShortsFacts(focus, strict, difficulty, paused, grant, shared, used)

    // --------------------------------------------------------------- decideShorts

    @Test
    fun `focus session always closes the feed whatever else is true`() {
        val decision = GuardPolicy.decideShorts(facts(focus = true, paused = true, grant = true, shared = true))
        assertEquals(GuardDecision.Block, decision)
    }

    @Test
    fun `balanced level pauses and offers an extension while quota lasts`() {
        assertEquals(GuardDecision.Pause(canContinue = true), GuardPolicy.decideShorts(facts(used = 2)))
        assertEquals(GuardDecision.Pause(canContinue = false), GuardPolicy.decideShorts(facts(used = 3)))
    }

    @Test
    fun `hardcore closes outright`() {
        assertEquals(GuardDecision.Block, GuardPolicy.decideShorts(facts(difficulty = GuardDifficulty.HARDCORE)))
    }

    @Test
    fun `strict mode removes the extension and voids a pause`() {
        assertEquals(GuardDecision.Pause(canContinue = false), GuardPolicy.decideShorts(facts(strict = true)))
        assertEquals(GuardDecision.Pause(canContinue = false), GuardPolicy.decideShorts(facts(strict = true, paused = true)))
    }

    @Test
    fun `grant and shared reel let the feed run`() {
        assertTrue(GuardPolicy.decideShorts(facts(grant = true)) is GuardDecision.Allow)
        assertTrue(GuardPolicy.decideShorts(facts(shared = true, difficulty = GuardDifficulty.HARDCORE)) is GuardDecision.Allow)
        assertTrue(GuardPolicy.decideShorts(facts(paused = true)) is GuardDecision.Allow)
    }

    @Test
    fun `levels get strictly firmer`() {
        val levels = GuardDifficulty.values()
        for (i in 1 until levels.size) {
            assertTrue(levels[i].waitSeconds >= levels[i - 1].waitSeconds || levels[i] == GuardDifficulty.HARDCORE)
            assertTrue(levels[i].dailyContinues <= levels[i - 1].dailyContinues)
            assertTrue(levels[i].doomscrollMinutes <= levels[i - 1].doomscrollMinutes)
        }
        assertEquals(GuardDifficulty.BALANCED, GuardDifficulty.parse("nonsense"))
        assertEquals(GuardDifficulty.STRICT, GuardDifficulty.parse("STRICT"))
    }

    @Test
    fun `pausing the guard respects focus strict and the daily quota`() {
        assertTrue(GuardPolicy.canPause(GuardDifficulty.GENTLE, 2, focusActive = false, strictActive = false))
        assertFalse(GuardPolicy.canPause(GuardDifficulty.GENTLE, 3, focusActive = false, strictActive = false))
        assertFalse(GuardPolicy.canPause(GuardDifficulty.GENTLE, 0, focusActive = true, strictActive = false))
        assertFalse(GuardPolicy.canPause(GuardDifficulty.GENTLE, 0, focusActive = false, strictActive = true))
        assertFalse(GuardPolicy.canPause(GuardDifficulty.HARDCORE, 0, focusActive = false, strictActive = false))
    }

    // -------------------------------------------------------------- ScrollSession

    private val minute = ScrollSession.MINUTE_MS

    @Test
    fun `constant scrolling for the threshold is a doomscroll`() {
        val session = ScrollSession()
        var t = 1_000L
        while (t <= 1_000L + 20 * minute) {
            session.onActivity(t, scrolled = true)
            t += 20_000L
        }
        assertTrue(session.isDoomscroll(t - 20_000L, thresholdMinutes = 20))
        assertFalse(session.isDoomscroll(t - 20_000L, thresholdMinutes = 30))
    }

    @Test
    fun `watching one long video is not a doomscroll`() {
        val session = ScrollSession()
        session.onActivity(0L, scrolled = true)
        var t = 0L
        while (t <= 25 * minute) {
            session.onActivity(t, scrolled = false)
            t += 30_000L
        }
        assertFalse(session.isDoomscroll(25 * minute, thresholdMinutes = 20))
        assertTrue(session.density(25 * minute) < 0.1)
    }

    @Test
    fun `a gap longer than two minutes starts a new session`() {
        val session = ScrollSession()
        for (i in 0..15) session.onActivity(i * 30_000L, scrolled = true)
        val afterGap = 15 * 30_000L + 3 * minute
        session.onActivity(afterGap, scrolled = true)
        assertEquals(0L, session.elapsedMinutes(afterGap))
    }

    @Test
    fun `a clock restart is treated as a new session`() {
        val session = ScrollSession()
        session.onActivity(10 * minute, scrolled = true)
        session.onActivity(5_000L, scrolled = true)
        assertEquals(0L, session.elapsedMinutes(5_000L))
    }

    // ---------------------------------------------------------------- ReelTracker

    @Test
    fun `counts a reel only when what is on screen changes`() {
        val tracker = ReelTracker()
        assertTrue(tracker.observe("yt", "a", 0L, scrolled = false))
        assertFalse(tracker.observe("yt", "a", 1_000L, scrolled = true))
        assertTrue(tracker.observe("yt", "b", 2_000L, scrolled = true))
        assertFalse(tracker.observe("yt", "c", 2_200L, scrolled = true))
        assertTrue(tracker.observe("yt", "d", 3_000L, scrolled = true))
    }

    @Test
    fun `without a fingerprint it falls back to spaced scroll events`() {
        val tracker = ReelTracker()
        assertFalse(tracker.observe("ig", null, 0L, scrolled = false))
        assertTrue(tracker.observe("ig", null, 100L, scrolled = true))
        assertFalse(tracker.observe("ig", null, 300L, scrolled = true))
        assertTrue(tracker.observe("ig", null, 900L, scrolled = true))
    }

    @Test
    fun `apps are tracked independently`() {
        val tracker = ReelTracker()
        assertTrue(tracker.observe("yt", "a", 0L, scrolled = false))
        assertTrue(tracker.observe("ig", "a", 10L, scrolled = false))
    }

    // ------------------------------------------------------------- SharedReelGate

    @Test
    fun `one reel from a chat plays and the next swipe ends it`() {
        val gate = SharedReelGate()
        gate.onFeedEntered(10_000L, arrivedFromMessagingAtMs = 8_000L, dmSeenAtMs = null)
        assertTrue(gate.isAllowed)
        gate.onNewReel()
        assertTrue(gate.isAllowed)
        gate.onNewReel()
        assertFalse(gate.isAllowed)
    }

    @Test
    fun `browsing into the feed is not a shared reel`() {
        val gate = SharedReelGate()
        gate.onFeedEntered(60_000L, arrivedFromMessagingAtMs = 10_000L, dmSeenAtMs = 20_000L)
        assertFalse(gate.isAllowed)
        gate.onFeedEntered(60_000L, arrivedFromMessagingAtMs = null, dmSeenAtMs = 50_000L)
        assertTrue(gate.isAllowed)
        gate.onFeedLeft()
        assertFalse(gate.isAllowed)
    }

    // ------------------------------------------------------------ ReelFingerprint

    private class Node(
        override val text: CharSequence? = null,
        override val contentDescription: CharSequence? = null,
        override val isVisibleToUser: Boolean = true,
        private val children: List<Node> = emptyList()
    ) : AccessibilityNodeView {
        override val viewIdResourceName: String? = null
        override fun childCount() = children.size
        override fun childAt(index: Int): AccessibilityNodeView? = children.getOrNull(index)
        override fun recycle() = Unit
    }

    @Test
    fun `fingerprint ignores counters chrome and off-screen reels`() {
        val first = Node(children = listOf(
            Node(text = "@creator_one"), Node(text = "Morning routine for exams"),
            Node(contentDescription = "Like"), Node(text = "1.2M"),
            Node(text = "@next_creator", isVisibleToUser = false)
        ))
        val sameReelMoreLikes = Node(children = listOf(
            Node(text = "@creator_one"), Node(text = "Morning routine for exams"),
            Node(contentDescription = "Like"), Node(text = "1.3M"),
            Node(text = "@someone_else", isVisibleToUser = false)
        ))
        val nextReel = Node(children = listOf(Node(text = "@creator_two"), Node(text = "A different caption")))
        assertEquals(ReelFingerprint.of(first), ReelFingerprint.of(sameReelMoreLikes))
        assertNotEquals(ReelFingerprint.of(first), ReelFingerprint.of(nextReel))
    }

    @Test
    fun `screens with only chrome have no fingerprint`() {
        assertNull(ReelFingerprint.of(Node(children = listOf(Node(contentDescription = "Share"), Node(text = "42")))))
        assertNull(ReelFingerprint.normalise("Subscribe"))
    }
}

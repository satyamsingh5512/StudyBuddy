package `in`.satym.studybuddy.toolkit

import `in`.satym.studybuddy.guard.InboxCandidate
import `in`.satym.studybuddy.guard.NotificationInboxPolicy
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** The inbox decision, kept pure so it can be checked without an Android runtime. */
class NotificationInboxPolicyTest {

    private val youtube = "com.google.android.youtube"
    private val blocked = setOf(youtube)

    private fun candidate(
        packageName: String = youtube,
        category: String? = "social",
        ongoing: Boolean = false,
        groupSummary: Boolean = false,
        hasText: Boolean = true
    ) = InboxCandidate(
        packageName = packageName,
        category = category,
        isOngoing = ongoing,
        isGroupSummary = groupSummary,
        hasText = hasText
    )

    private fun capture(
        value: InboxCandidate = candidate(),
        selfPackage: String = "in.satym.studybuddy",
        packages: Set<String> = blocked,
        onlyDuringFocus: Boolean = false,
        focusActive: Boolean = false
    ) = NotificationInboxPolicy.shouldCapture(
        candidate = value,
        selfPackage = selfPackage,
        blockedPackages = packages,
        onlyDuringFocus = onlyDuringFocus,
        focusActive = focusActive
    )

    @Test
    fun `captures an alert from a selected app`() {
        assertTrue(capture())
    }

    @Test
    fun `never captures StudyBuddy's own notifications`() {
        assertFalse(capture(candidate(packageName = "in.satym.studybuddy"), selfPackage = "in.satym.studybuddy"))
    }

    @Test
    fun `ignores apps the user did not select`() {
        assertFalse(capture(candidate(packageName = "com.android.chrome")))
    }

    @Test
    fun `does not touch ongoing notifications`() {
        assertFalse(capture(candidate(ongoing = true)))
    }

    @Test
    fun `does not touch group summaries`() {
        assertFalse(capture(candidate(groupSummary = true)))
    }

    @Test
    fun `does not store an empty notification`() {
        assertFalse(capture(candidate(hasText = false)))
    }

    @Test
    fun `leaves safety critical categories alone`() {
        val safe = listOf(
            "call", "alarm", "event", "reminder", "transport",
            "progress", "service", "system", "navigation"
        )
        safe.forEach { category ->
            assertFalse("category $category must pass through", capture(candidate(category = category)))
        }
    }

    @Test
    fun `messages are holdable when the user selected the app`() {
        assertTrue(capture(candidate(category = "msg")))
    }

    @Test
    fun `focus only mode ignores notifications outside a session`() {
        assertFalse(capture(onlyDuringFocus = true, focusActive = false))
    }

    @Test
    fun `focus only mode holds notifications during a session`() {
        assertTrue(capture(onlyDuringFocus = true, focusActive = true))
    }

    @Test
    fun `always mode holds outside a session`() {
        assertTrue(capture(onlyDuringFocus = false, focusActive = false))
    }

    @Test
    fun `an empty selection holds nothing`() {
        assertFalse(capture(packages = emptySet()))
    }
}

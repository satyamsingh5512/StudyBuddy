package `in`.satym.studybuddy.digitaldiscipline

import `in`.satym.studybuddy.R
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.PixelFormat
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.view.Gravity
import android.view.WindowManager
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import androidx.annotation.Nullable
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.app.ServiceCompat
import android.app.KeyguardManager
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors

/**
 * Consumer mode only: every five seconds, read the most recent foreground package
 * after explicit Usage Access consent. The service never reads screen text, clicks
 * another app, changes device settings, force-stops, or suspends a package.
 */
class ConsumerEnforcementService : Service() {
    private val channelId = "studybuddy-digital-discipline"
    private val notificationId = 9302
    private val inspectEveryMs = 5_000L
    private val handler = Handler(Looper.getMainLooper())
    private lateinit var database: DigitalDisciplineDatabase
    private lateinit var preferences: DigitalDisciplinePreferences
    private lateinit var capabilities: CapabilityManager
    private lateinit var executor: ExecutorService
    private var windowManager: WindowManager? = null
    private var overlay: LinearLayout? = null
    private var countdownRunnable: Runnable? = null
    @Volatile private var interventionPackage: String? = null

    private val inspect = object : Runnable {
        override fun run() {
            executor.execute { inspectForeground() }
            handler.postDelayed(this, inspectEveryMs)
        }
    }

    override fun onCreate() {
        super.onCreate()
        database = DigitalDisciplineDatabase.get(applicationContext)
        preferences = DigitalDisciplinePreferences(applicationContext)
        capabilities = CapabilityManager(applicationContext)
        executor = Executors.newSingleThreadExecutor()
        windowManager = getSystemService(WINDOW_SERVICE) as WindowManager
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        // startForeground has to be called on every start, including the one we are
        // about to refuse. A service started with startForegroundService that stops
        // without it crashes the whole app ("did not then call startForeground"),
        // which is what happened when focus started after a permission was revoked.
        createChannel()
        val notification = NotificationCompat.Builder(this, channelId)
            .setSmallIcon(R.drawable.ic_stat_studybuddy)
            .setContentTitle("StudyBuddy anti-doomscroll is on")
            .setContentText("Apps you marked Intervene or Block are interrupted while a focus timer runs")
            .setOngoing(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .build()
        startForeground(notificationId, notification)
        if (!preferences.consumerMonitoringEnabled() || !capabilities.hasUsageAccess() || !capabilities.hasOverlayPermission()) {
            ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
            stopSelf()
            return START_NOT_STICKY
        }
        handler.removeCallbacks(inspect)
        handler.post(inspect)
        return START_STICKY
    }

    private fun createChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val channel = NotificationChannel(channelId, "Digital Discipline", NotificationManager.IMPORTANCE_LOW).apply {
            description = "Visible while user-enabled consumer focus interventions are running"
        }
        getSystemService(NotificationManager::class.java)?.createNotificationChannel(channel)
    }

    private fun screenInteractive(): Boolean {
        val power = getSystemService(POWER_SERVICE) as? PowerManager
        if (power?.isInteractive != true) return false
        // An overlay cannot draw over the lock screen, and the last app in front is
        // still reported while the keyguard is up.
        val keyguard = getSystemService(KEYGUARD_SERVICE) as? KeyguardManager
        return keyguard?.isKeyguardLocked != true
    }

    /** Last app seen coming to the foreground, carried across polls. */
    private var lastForegroundPackage: String? = null

    /** End of the window the previous poll already read. */
    private var lastEventQueryMs = 0L

    /**
     * Returns the app currently in front.
     *
     * The old version only looked at the last 15 seconds and returned null when
     * nothing had changed in that time. Staying inside Instagram produces no new
     * foreground event, so an app that was already open when focus started — or
     * that the user simply stayed in — was never noticed. The foreground app is
     * now remembered between polls and only replaced when a newer event arrives.
     * The first poll looks back ten minutes to find what is already on screen.
     */
    private fun foregroundPackage(): String? {
        val usage = getSystemService(Context.USAGE_STATS_SERVICE) as? UsageStatsManager ?: return lastForegroundPackage
        val now = System.currentTimeMillis()
        // Overlap by a few seconds: events can be delivered slightly late.
        val from = if (lastEventQueryMs == 0L || now < lastEventQueryMs) now - 10 * 60_000L else lastEventQueryMs - 5_000L
        val events = runCatching { usage.queryEvents(from, now) }.getOrNull() ?: return lastForegroundPackage
        val event = UsageEvents.Event()
        var latest = 0L
        var candidate: String? = null
        while (events.hasNextEvent()) {
            events.getNextEvent(event)
            val foreground = event.eventType == UsageEvents.Event.MOVE_TO_FOREGROUND ||
                (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && event.eventType == UsageEvents.Event.ACTIVITY_RESUMED)
            if (foreground && event.timeStamp >= latest) {
                latest = event.timeStamp
                candidate = event.packageName
            }
        }
        lastEventQueryMs = now
        if (candidate != null) lastForegroundPackage = candidate
        return lastForegroundPackage
    }

    private fun inspectForeground() {
        val userId = preferences.userId() ?: return
        if (!screenInteractive()) {
            handler.post { hideIntervention() }
            return
        }
        val focus = FocusEngine(database.dao()).status(userId)
        if (focus == null || focus.state != FocusState.ACTIVE.name) {
            handler.post { hideIntervention() }
            return
        }
        val packageName = foregroundPackage()
        if (packageName == null || packageName == applicationContext.packageName) {
            handler.post { hideIntervention() }
            return
        }
        val protectedApp = database.dao().protectedApp(userId, packageName)
        val policy = runCatching { protectedApp?.policy?.let(AppPolicy::valueOf) }.getOrNull() ?: AppPolicy.ALLOW
        if (policy != AppPolicy.INTERVENE && policy != AppPolicy.BLOCK) {
            handler.post { hideIntervention() }
            return
        }
        if (interventionPackage == packageName) return
        val evaluation = DoomscrollScorer.evaluate(mapOf("surface_entry" to 1), policy = policy)
        if (!evaluation.triggered) return
        val now = System.currentTimeMillis()
        database.dao().insertDoomscrollEvent(DoomscrollEventEntity(newLocalId(), userId, packageName, "protected_surface_detected", evaluation.score, evaluation.reasons.joinToString(","), now))
        database.dao().insertBlockedAttempt(BlockedAttemptEntity(newLocalId(), userId, focus.id, packageName, ControlLevel.CONSUMER.name, "intervention_requested", now))
        handler.post { showIntervention(userId, focus.id, packageName, policy) }
    }

    private fun showIntervention(userId: String, sessionId: String, packageName: String, policy: AppPolicy) {
        hideIntervention()
        if (!capabilities.hasOverlayPermission()) return
        interventionPackage = packageName
        val view = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setPadding(48, 48, 48, 48)
            setBackgroundColor(Color.argb(242, 9, 12, 18))
        }
        val title = TextView(this).apply {
            text = "Doomscrolling interruption"
            setTextColor(Color.WHITE)
            textSize = 24f
            gravity = Gravity.CENTER
        }
        val detail = TextView(this).apply {
            text = "Configured app: $packageName\nRule: ${policy.name.lowercase()}\nStudyBuddy will return you to focus after this 10-second pause."
            setTextColor(Color.LTGRAY)
            textSize = 16f
            gravity = Gravity.CENTER
            setPadding(0, 24, 0, 24)
        }
        val counter = TextView(this).apply {
            setTextColor(Color.rgb(251, 191, 36))
            textSize = 44f
            gravity = Gravity.CENTER
        }
        val open = Button(this).apply {
            text = "Open StudyBuddy now"
            setOnClickListener {
                recordIntervention(userId, sessionId, packageName, "user_returned_to_studybuddy", true)
                openStudyBuddy()
                hideIntervention()
            }
        }
        view.addView(title)
        view.addView(detail)
        view.addView(counter)
        view.addView(open)
        try {
            val type = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY else WindowManager.LayoutParams.TYPE_PHONE
            windowManager?.addView(view, WindowManager.LayoutParams(
                WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.MATCH_PARENT, type,
                WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN, PixelFormat.TRANSLUCENT
            ).apply { gravity = Gravity.CENTER })
            overlay = view
            var remaining = 10
            val tick = object : Runnable {
                override fun run() {
                    if (overlay !== view) return
                    counter.text = remaining.toString()
                    if (remaining <= 0) {
                        recordIntervention(userId, sessionId, packageName, "consumer_return_to_studybuddy", true)
                        openStudyBuddy()
                        hideIntervention()
                        return
                    }
                    remaining -= 1
                    handler.postDelayed(this, 1_000L)
                }
            }
            countdownRunnable = tick
            handler.post(tick)
        } catch (_: Exception) {
            interventionPackage = null
            overlay = null
        }
    }

    private fun recordIntervention(userId: String, sessionId: String, packageName: String, action: String, complete: Boolean) {
        executor.execute {
            database.dao().insertIntervention(InterventionEventEntity(newLocalId(), userId, sessionId, packageName, null, action, 10, complete, System.currentTimeMillis()))
        }
    }

    private fun openStudyBuddy() {
        val launch = packageManager.getLaunchIntentForPackage(packageName)
        if (launch != null) {
            launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
            // An uncaught throw would terminate this foreground service during an
            // active intervention; failing to foreground the app is recoverable.
            runCatching { startActivity(launch) }
        }
    }

    private fun hideIntervention() {
        countdownRunnable?.let(handler::removeCallbacks)
        countdownRunnable = null
        overlay?.let {
            try { windowManager?.removeView(it) } catch (_: Exception) { }
        }
        overlay = null
        interventionPackage = null
    }

    override fun onDestroy() {
        handler.removeCallbacksAndMessages(null)
        hideIntervention()
        if (::executor.isInitialized) executor.shutdownNow()
        super.onDestroy()
    }

    @Nullable override fun onBind(intent: Intent?): IBinder? = null
}

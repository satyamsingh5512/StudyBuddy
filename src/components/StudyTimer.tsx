import { useEffect, useState, useCallback, useRef } from 'react';
import { Play, Pause, Settings, RotateCcw, Clock, Maximize } from 'lucide-react';
import { motion, AnimatePresence, useDragControls } from 'framer-motion';
import { useAtom } from 'jotai';
import { studyingAtom, studyTimeAtom, userAtom, timerSessionStartAtom } from '@/store/atoms';
import { Button } from './ui/button';
import { GlassCard as Card, GlassCardContent as CardContent } from '@/components/dashboard/glass';
import { formatTime } from '@/lib/utils';
import { useUpdateProfile } from '@/lib/queries';
import { apiFetch } from '@/config/api';
import { useToast } from './ui/use-toast';
import { soundManager } from '@/lib/sounds';
import { Trash2, Plus } from 'lucide-react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { Slider } from './ui/slider';
import { Switch } from './ui/switch';

import FullscreenTimer from './FullscreenTimer';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from './ui/dialog';
import { Input } from './ui/input';
import { Label } from './ui/label';
import {
  isDesktopApp,
  getDesktopTimer,
  acknowledgeDesktopTimerSave,
  syncDesktopTimer,
  controlDesktopTimer,
  onDesktopTimerUpdate,
  onDesktopTimerSaveRequest,
  onDesktopTimerComplete,
  type DesktopTimerSaveRequest,
} from '@/lib/desktop';

interface Lap {
  id: number;
  time: number;
  timestamp: Date;
}

export default function StudyTimer() {
  const [user, setUser]: any = useAtom(userAtom);
  const [studying, setStudying] = useAtom(studyingAtom);
  const [studyTime, setStudyTime] = useAtom(studyTimeAtom);
  const [timerSessionStart, setTimerSessionStart] = useAtom(timerSessionStartAtom);
  const [isExpanded, setIsExpanded] = useState(false);
  // Full-viewport drag boundary: framer-motion measures dragConstraints
  // against this element's actual bounding box (the whole screen) rather
  // than tiny pixel offsets from the timer's starting position, so the
  // timer can be dragged anywhere on the page, not just wiggled in place.
  const dragBoundaryRef = useRef<HTMLDivElement>(null);
  // OPTIMIZATION: Lazy state initialization - only reads localStorage once
  const [pomodoroDuration, setPomodoroDuration] = useState(() => {
    if (typeof window === 'undefined') return 50;
    const saved = localStorage.getItem('pomodoroDuration');
    const parsed = saved ? parseInt(saved, 10) : NaN;
    return !isNaN(parsed) && parsed >= 1 && parsed <= 120 ? parsed : 50;
  });
  const [tempDuration, setTempDuration] = useState(pomodoroDuration);
  // Unlimited mode skips the auto-stop-at-duration behavior and just counts
  // up indefinitely, for open-ended study sessions without a fixed target.
  const [unlimitedTimer, setUnlimitedTimer] = useState(() => {
    if (typeof window === 'undefined') return false;
    return localStorage.getItem('unlimitedTimer') === 'true';
  });
  const [tempUnlimitedTimer, setTempUnlimitedTimer] = useState(unlimitedTimer);
  const [showSettings, setShowSettings] = useState(false);
  const [showFullscreen, setShowFullscreen] = useState(false);
  const [laps, setLaps] = useState<Lap[]>([]);
  const { toast } = useToast();
  // Drag is started explicitly from the card header handle only, so taps in
  // inputs/selects/buttons never get stolen by framer-motion's touch-drag
  // (which otherwise prevents the mobile soft keyboard from staying open).
  const dragControls = useDragControls();

  const [selectedSubject, setSelectedSubject] = useState<string | undefined>();
  const [newSubject, setNewSubject] = useState('');
  const { mutateAsync: updateProfile } = useUpdateProfile();
  const desktopApp = isDesktopApp();
  const handledDesktopSaveIds = useRef(new Set<string>());

  const handleAddSubject = async () => {
    const name = newSubject.trim();
    if (!name || !user) return;
    const currentSubjects: string[] = user.subjects || [];
    if (currentSubjects.some((s) => s.toLowerCase() === name.toLowerCase())) {
      setSelectedSubject(currentSubjects.find((s) => s.toLowerCase() === name.toLowerCase()));
      setNewSubject('');
      return;
    }

    const updatedSubjects = [...currentSubjects, name];
    
    try {
      await updateProfile({ subjects: updatedSubjects });
      setUser((prev: any) => ({ ...prev, subjects: updatedSubjects }));
      setSelectedSubject(name);
      setNewSubject('');
    } catch (e) {
      toast({ title: 'Error', description: 'Failed to add subject' });
    }
  };

  const handleRemoveSubject = async (subject: string) => {
    if (!user) return;
    const currentSubjects = user.subjects || [];
    const updatedSubjects = currentSubjects.filter(s => s !== subject);
    
    try {
      await updateProfile({ subjects: updatedSubjects });
      setUser((prev: any) => ({ ...prev, subjects: updatedSubjects }));
      if (selectedSubject === subject) {
        setSelectedSubject(undefined);
      }
    } catch (e) {
      toast({ title: 'Error', description: 'Failed to remove subject' });
    }
  };

  const POMODORO_DURATION = pomodoroDuration * 60;

  const saveSession = useCallback(async ({
    minutes,
    startTime,
    endTime,
  }: {
    minutes: number;
    startTime?: string;
    endTime?: string;
  }) => {
    if (minutes < 0) return;
    if (!startTime && minutes < 1) return;

    const { enqueueOutbox, newMutationId } = await import('@/lib/offline/outbox');
    const mutationId = newMutationId();
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const payload = {
      duration: minutes,
      subject: selectedSubject,
      ...(startTime ? { startTime } : {}),
      ...(endTime ? { endTime } : {}),
      ...(timezone ? { timezone } : {}),
      clientMutationId: mutationId,
    };

    try {
      const res = await apiFetch('/timer/session', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Client-Mutation-Id': mutationId,
        },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        throw new Error(`Timer save failed (${res.status})`);
      }

      const data = await res.json();
      const pointsEarned = typeof data.pointsEarned === 'number' ? data.pointsEarned : minutes;
      const durationSaved = typeof data?.session?.duration === 'number' ? data.session.duration : minutes;
      const updatedStreak = typeof data?.streak === 'number' ? data.streak : undefined;

      if (pointsEarned !== 0 || durationSaved !== 0 || typeof updatedStreak === 'number') {
        setUser((prev: any) => {
          if (!prev) return prev;
          return {
            ...prev,
            totalPoints: (typeof prev.totalPoints === 'number' ? prev.totalPoints : 0) + pointsEarned,
            totalStudyMinutes: (typeof prev.totalStudyMinutes === 'number' ? prev.totalStudyMinutes : 0) + durationSaved,
            ...(typeof updatedStreak === 'number' ? { streak: updatedStreak } : {}),
          };
        });
      }

      if (minutes > 0) {
        toast({
          title: 'Session saved!',
          description: data.message || `+${pointsEarned} points earned`,
        });
      }
      window.dispatchEvent(new CustomEvent('studybuddy:timer-session-saved'));
    } catch (error) {
      console.error('Failed to save session:', error);
      // Keep the same id for a response-loss retry so the server cannot
      // double-count points or study minutes after reconnection.
      enqueueOutbox({
        id: mutationId,
        type: 'timer-session',
        path: '/timer/session',
        method: 'POST',
        body: payload,
      });
      if (minutes > 0) {
        setUser((prev: any) => {
          if (!prev) return prev;
          return {
            ...prev,
            totalPoints: (typeof prev.totalPoints === 'number' ? prev.totalPoints : 0) + minutes,
            totalStudyMinutes: (typeof prev.totalStudyMinutes === 'number' ? prev.totalStudyMinutes : 0) + minutes,
          };
        });
      }
      toast({
        title: 'Session saved offline',
        description: 'Stored on this device. It will sync when the connection is restored',
      });
    }
  }, [setUser, toast, selectedSubject]);

  useEffect(() => {
    // Electron owns the timer tick so the tray/widget and web UI cannot race
    // each other. The browser still uses this local interval.
    if (desktopApp || !studying || showFullscreen) return;

    const interval = setInterval(() => {
      setStudyTime((prev) => {
        const newTime = prev + 1;
        // Unlimited mode: keep counting, never auto-stop or auto-save.
        if (unlimitedTimer) return newTime;
        // Check if Pomodoro completed
        if (newTime >= POMODORO_DURATION) {
          // Stop the timer
          setStudying(false);
          // Play completion sound
          soundManager.playTimerComplete();
          // Save the session and award points
          const minutes = Math.floor(newTime / 60);
          const endTime = new Date().toISOString();
          const startTime = timerSessionStart || new Date(Date.now() - (newTime * 1000)).toISOString();
          saveSession({ minutes, startTime, endTime });
          setTimerSessionStart(null);
          // Show completion message
          toast({
            title: 'Pomodoro Complete! 🎉',
            description: `Great job! You studied for ${pomodoroDuration} minutes. Points awarded!`,
          });
          // Reset time
          setStudyTime(0);
          return 0;
        }
        return newTime;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [desktopApp, studying, showFullscreen, setStudyTime, POMODORO_DURATION, pomodoroDuration, toast, setStudying, saveSession, timerSessionStart, setTimerSessionStart, unlimitedTimer]);

  // ---- Desktop widget sync ----
  // Push settings to the main process so the OS-wide floating dot stays in
  // sync, and listen for completion events fired by the main process tick.
  useEffect(() => {
    if (!desktopApp) return;
    void syncDesktopTimer({ pomodoroDuration, unlimited: unlimitedTimer });
  }, [desktopApp, pomodoroDuration, unlimitedTimer]);

  useEffect(() => {
    if (!desktopApp) return;
    let mounted = true;
    const applyState = (state: Awaited<ReturnType<typeof getDesktopTimer>>) => {
      if (!mounted || !state) return;
      setStudying(state.studying);
      setStudyTime(state.studyTime);
      setTimerSessionStart(state.sessionStart ?? null);
    };
    // Receive ticks from the main process (keeps the widget in sync)
    const unsubUpdate = onDesktopTimerUpdate((state) => {
      applyState(state);
    });
    const saveDesktopRequest = async (payload: DesktopTimerSaveRequest) => {
      if (!payload?.id || handledDesktopSaveIds.current.has(payload.id)) return;
      handledDesktopSaveIds.current.add(payload.id);
      const minutes = Number.isFinite(payload.minutes) ? Math.max(0, payload.minutes) : 0;
      const startTime = payload.startTime || new Date(Date.now() - minutes * 60 * 1000).toISOString();
      await saveSession({ minutes, startTime, endTime: payload.endTime || new Date().toISOString() });
      setTimerSessionStart(null);
      await acknowledgeDesktopTimerSave(payload.id);
    };
    const unsubSave = onDesktopTimerSaveRequest(saveDesktopRequest);
    // A widget may already be running before the dashboard is mounted. The
    // main process also replays saves that were emitted while this route was
    // not mounted, so a completed session cannot disappear between screens.
    void getDesktopTimer().then((state) => {
      applyState(state);
      for (const request of state?.pendingSaves || []) void saveDesktopRequest(request);
    });
    // Completion is a UI event; saving is handled by the save-request event so
    // manual stop-and-save and automatic completion share one write path.
    const unsubComplete = onDesktopTimerComplete(({ pomodoroDuration: pd }) => {
      soundManager.playTimerComplete();
      toast({
        title: 'Pomodoro Complete!',
        description: `Great job! You studied for ${pd} minutes. Points awarded!`,
      });
    });
    return () => {
      mounted = false;
      unsubUpdate();
      unsubSave();
      unsubComplete();
    };
  }, [desktopApp, setStudying, setStudyTime, setTimerSessionStart, saveSession, toast]);

  const toggleStudying = () => {
    const next = !studying;
    if (next && !timerSessionStart) {
      setTimerSessionStart(new Date().toISOString());
    }
    setStudying(next);
    soundManager.playClick();
    // Sync with the OS-wide widget
    if (desktopApp) {
      void controlDesktopTimer(next ? 'start' : 'pause');
    }
  };

  const clearTimer = async () => {
    if (desktopApp) await controlDesktopTimer('pause');
    if (timerSessionStart || studyTime > 0) {
      const minutes = Math.floor(studyTime / 60);
      const endTime = new Date().toISOString();
      const startTime = timerSessionStart || new Date(Date.now() - (studyTime * 1000)).toISOString();
      await saveSession({
        minutes,
        startTime,
        endTime,
      });
    }

    setStudying(false);
    setStudyTime(0);
    setTimerSessionStart(null);
    if (desktopApp) await controlDesktopTimer('reset');
    setLaps([]);
    soundManager.playClick();
    toast({ title: 'Timer cleared', description: 'All progress reset' });
  };

  const addLap = () => {
    if (studyTime > 0) {
      const newLap: Lap = {
        id: Date.now(),
        time: studyTime,
        timestamp: new Date(),
      };
      setLaps([newLap, ...laps]);
      soundManager.playClick();
      toast({ title: 'Lap recorded', description: formatTime(studyTime) });
    }
  };

  const stopAndSave = async () => {
    if (desktopApp) await controlDesktopTimer('pause');
    if (timerSessionStart || studyTime > 0) {
      const minutes = Math.floor(studyTime / 60);
      const endTime = new Date().toISOString();
      const startTime = timerSessionStart || new Date(Date.now() - (studyTime * 1000)).toISOString();
      await saveSession({
        minutes,
        startTime,
        endTime,
      });
      setStudying(false);
      setStudyTime(0);
      setTimerSessionStart(null);
      setLaps([]);
      if (desktopApp) await controlDesktopTimer('reset');
      return;
    }

    setStudying(false);
    setStudyTime(0);
    setTimerSessionStart(null);
    setLaps([]);
    if (desktopApp) await controlDesktopTimer('reset');
  };

  const toggleExpanded = () => {
    setIsExpanded(!isExpanded);
  };

  const handleOpenSettings = () => {
    setTempDuration(pomodoroDuration);
    setTempUnlimitedTimer(unlimitedTimer);
    setShowSettings(true);
  };

  const saveDuration = () => {
    const clamped = Math.max(1, Math.min(120, tempDuration));
    setPomodoroDuration(clamped);
    localStorage.setItem('pomodoroDuration', clamped.toString());
    setUnlimitedTimer(tempUnlimitedTimer);
    localStorage.setItem('unlimitedTimer', tempUnlimitedTimer.toString());
    // Notify other components (e.g. FullscreenTimer) of the change
    window.dispatchEvent(new StorageEvent('storage', {
      key: 'pomodoroDuration',
      newValue: clamped.toString(),
    }));
    window.dispatchEvent(new StorageEvent('storage', {
      key: 'unlimitedTimer',
      newValue: tempUnlimitedTimer.toString(),
    }));
    setShowSettings(false);
    toast({
      title: 'Timer duration updated',
      description: tempUnlimitedTimer
        ? 'Unlimited mode enabled. The timer will count up with no cap.'
        : `Pomodoro set to ${clamped} minutes`,
    });
  };

  return (
    <div ref={dragBoundaryRef} className="fixed inset-0 z-50 pointer-events-none">
      {/* Full-viewport drag boundary: dragConstraints={dragBoundaryRef} makes
          framer-motion measure against this element's real bounding box
          (the whole screen), so the timer can be dragged anywhere on the
          page instead of being boxed into a small region near the corner. */}
      <AnimatePresence mode="wait">
        {!isExpanded ? (
          <motion.div
            key="collapsed-button"
            drag
            dragMomentum={false}
            dragConstraints={dragBoundaryRef}
            whileDrag={{ scale: 1.05, cursor: 'grabbing' }}
            initial={{ scale: 0.8, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.8, opacity: 0 }}
            transition={{
              type: "spring",
              stiffness: 400,
              damping: 25
            }}
            className="absolute bottom-4 sm:bottom-6 right-4 sm:right-6 cursor-grab active:cursor-grabbing pointer-events-auto"
          >
            {/* RESPONSIVE FIX: Touch target min 44x44px */}
            <Button
              onClick={toggleExpanded}
              size="icon"
              className="h-14 w-14 sm:h-12 sm:w-12 rounded-full bg-background text-foreground border border-border hover:bg-secondary transition-colors duration-150"
              title="Open Pomodoro timer"
              aria-label="Open Pomodoro timer"
            >
              <Clock className="h-6 w-6 sm:h-5 sm:w-5 text-foreground" aria-hidden="true" />
            </Button>
            {/* Minimal active indicator */}
            {studying && (
              <div className="absolute -top-1 -right-1 h-3 w-3 bg-success rounded-full border-2 border-background" aria-hidden="true"></div>
            )}
          </motion.div>
        ) : (
          <motion.div
            key="expanded-card"
            drag
            dragControls={dragControls}
            dragListener={false}
            dragMomentum={false}
            dragConstraints={dragBoundaryRef}
            whileDrag={{ cursor: 'grabbing' }}
            initial={{ opacity: 0, scale: 0.95, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 10 }}
            transition={{
              type: "spring",
              stiffness: 300,
              damping: 30,
              mass: 1
            }}
            className="absolute bottom-4 sm:bottom-6 right-4 sm:right-6 pointer-events-auto"
          >
            {/* RESPONSIVE FIX: Fluid width for mobile */}
            <Card tier="elevated" style={{ width: 'clamp(280px, 90vw, 320px)' }}>
              <CardContent className="p-4 sm:p-6">
                {/* Header — the only drag handle, so form fields stay tappable */}
                <div
                  className="flex items-center justify-between mb-4 cursor-grab active:cursor-grabbing touch-none select-none"
                  onPointerDown={(e) => dragControls.start(e)}
                >
                  <div className="flex items-center gap-3">
                    <div className="p-2 bg-muted rounded-lg">
                      <Clock className="h-4 w-4 text-muted-foreground" />
                    </div>
                    <div>
                      <h3 className="font-medium text-sm">Pomodoro Timer</h3>
                      <p className="text-xs text-muted-foreground">
                        {pomodoroDuration}min sessions
                      </p>
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={toggleExpanded}
                    onPointerDown={(e) => e.stopPropagation()}
                    className="h-10 w-10 p-0"
                    aria-label="Close timer"
                  >
                    <svg aria-hidden="true" className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </Button>
                </div>

                {/* Timer Display - RESPONSIVE FIX: Fluid font size */}
                <div className="text-center mb-4">
                  <div className="font-mono font-bold mb-1" style={{ fontSize: 'clamp(2rem, 6vw, 3rem)' }}>
                    {studying ? formatTime(studyTime) : (studyTime > 0 ? formatTime(studyTime) : (unlimitedTimer ? '00:00:00' : `${pomodoroDuration}:00`))}
                  </div>
                  <p className="text-xs sm:text-sm text-muted-foreground">
                    {unlimitedTimer
                      ? (studying ? 'Studying now · Unlimited' : (studyTime > 0 ? 'Paused · Unlimited' : 'Unlimited mode'))
                      : (studying ? 'Studying now' : (studyTime > 0 ? 'Paused' : 'Ready to start'))}
                  </p>
                </div>

                {/* Subject / topic selector.
                    NOTE: the "new topic" input lives OUTSIDE SelectContent.
                    An <input> nested inside Radix SelectContent steals/closes
                    focus on mobile, so the soft keyboard flashes open then is
                    immediately dismissed ("always rejects keyboard opening").
                    It also needs >=16px font to avoid iOS zoom-dismiss. */}
                <div className="mb-4 space-y-2" onPointerDown={(e) => e.stopPropagation()}>
                  <Select value={selectedSubject} onValueChange={setSelectedSubject}>
                    <SelectTrigger className="w-full text-sm h-11">
                      <SelectValue placeholder="Select Subject" />
                    </SelectTrigger>
                    <SelectContent>
                      {(user?.subjects ?? []).map((sub: string) => (
                        <SelectItem key={sub} value={sub}>{sub}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <div className="flex items-center gap-2">
                    <Input
                      type="text"
                      inputMode="text"
                      enterKeyHint="done"
                      autoComplete="off"
                      autoCorrect="off"
                      autoCapitalize="sentences"
                      aria-label="Add new topic or subject"
                      placeholder="New topic / subject"
                      value={newSubject}
                      onChange={(e) => setNewSubject(e.target.value)}
                      className="h-11 text-[16px] sm:text-xs"
                      onPointerDown={(e) => e.stopPropagation()}
                      onTouchStart={(e) => e.stopPropagation()}
                      onKeyDown={(e) => {
                        e.stopPropagation();
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void handleAddSubject();
                        }
                      }}
                    />
                    <Button
                      size="sm"
                      onClick={() => void handleAddSubject()}
                      onPointerDown={(e) => e.stopPropagation()}
                      className="h-11 shrink-0 px-3"
                      aria-label="Add topic"
                    >
                      <Plus className="h-4 w-4" />
                    </Button>
                  </div>
                  {(user?.subjects ?? []).length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {(user?.subjects ?? []).map((sub: string) => (
                        <span
                          key={sub}
                          className={`inline-flex items-center gap-1 rounded-full border px-2 py-1 text-[11px] leading-none ${selectedSubject === sub ? 'border-primary/50 bg-primary/10' : 'border-border/60 bg-muted/50'}`}
                        >
                          <button
                            type="button"
                            className="max-w-[120px] truncate"
                            onClick={() => setSelectedSubject(sub)}
                            title={sub}
                          >
                            {sub}
                          </button>
                          <button
                            type="button"
                            aria-label={`Remove ${sub}`}
                            className="inline-flex h-5 w-5 items-center justify-center rounded-full text-muted-foreground hover:text-red-600"
                            onClick={() => void handleRemoveSubject(sub)}
                            onPointerDown={(e) => e.stopPropagation()}
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {/* Progress Bar */}
                {studyTime > 0 && !unlimitedTimer && (
                  <div className="mb-4">
                    <div className="w-full bg-muted rounded-full h-2">
                      <div
                        className="bg-primary h-2 rounded-full transition-all duration-300"
                        style={{
                          width: `${Math.min((studyTime / POMODORO_DURATION) * 100, 100)}%`
                        }}
                      />
                    </div>
                    <p className="text-xs text-center mt-1 text-muted-foreground">
                      {Math.round(Math.min((studyTime / POMODORO_DURATION) * 100, 100))}% complete
                    </p>
                  </div>
                )}

                {/* Controls - RESPONSIVE FIX: Touch targets min 44x44px, wrap on small screens */}
                <div className="flex flex-wrap gap-2 justify-center">
                  <Button
                    size="sm"
                    onClick={toggleStudying}
                    variant={studying ? 'default' : 'outline'}
                    className="flex-1 min-w-[80px] min-h-[44px]"
                  >
                    {studying ? <Pause className="h-4 w-4 mr-2" /> : <Play className="h-4 w-4 mr-2" />}
                    {studying ? 'Pause' : 'Start'}
                  </Button>

                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setShowFullscreen(true)}
                    className="flex-1 min-w-[80px] min-h-[44px]"
                  >
                    <Maximize className="h-4 w-4 mr-2" />
                    Focus
                  </Button>

                  <Dialog open={showSettings} onOpenChange={setShowSettings}>
                    <DialogTrigger asChild>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={handleOpenSettings}
                        className="flex-1 min-w-[80px] min-h-[44px]"
                      >
                        <Settings className="h-4 w-4 mr-2" />
                        Settings
                      </Button>
                    </DialogTrigger>
                    <DialogContent className="w-[90vw] max-w-md">
                      <DialogHeader>
                        <DialogTitle>Timer Settings</DialogTitle>
                      </DialogHeader>
                      <div className="space-y-6">
                        <div className="space-y-3">
                          <div className="flex items-center justify-between">
                            <Label htmlFor="duration-slider">Focus Duration</Label>
                            <span className="text-2xl font-bold tabular-nums">
                              {tempDuration}<span className="text-sm font-normal text-muted-foreground ml-1">min</span>
                            </span>
                          </div>
                          <Slider
                            id="duration-slider"
                            aria-label="Focus Duration"
                            min={1}
                            max={120}
                            step={1}
                            value={tempDuration}
                            onChange={setTempDuration}
                          />
                          <div className="flex justify-between text-xs text-muted-foreground">
                            <span>1 min</span>
                            <span>30 min</span>
                            <span>60 min</span>
                            <span>90 min</span>
                            <span>120 min</span>
                          </div>
                        </div>
                        <div className="flex items-center justify-between rounded-lg border border-border/50 p-3">
                          <div>
                            <Label htmlFor="unlimited-timer-switch">Unlimited timer</Label>
                            <p className="text-xs text-muted-foreground mt-0.5">
                              Count up with no fixed duration or auto-stop.
                            </p>
                          </div>
                          <Switch
                            id="unlimited-timer-switch"
                            checked={tempUnlimitedTimer}
                            onCheckedChange={setTempUnlimitedTimer}
                            aria-label="Unlimited timer"
                          />
                        </div>
                        <Button onClick={saveDuration} className="w-full">
                          Save Duration
                        </Button>
                      </div>
                    </DialogContent>
                  </Dialog>

                  {(studying || studyTime > 0) && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={stopAndSave}
                      className="flex-1 min-w-[80px] min-h-[44px]"
                    >
                      <svg className="h-4 w-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 10a1 1 0 011-1h4a1 1 0 011 1v4a1 1 0 01-1 1H9a1 1 0 01-1-1v-4z" />
                      </svg>
                      Save & Exit
                    </Button>
                  )}

                  {studyTime > 0 && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={clearTimer}
                      className="flex-1 min-w-[80px] min-h-[44px]"
                    >
                      <RotateCcw className="h-4 w-4 mr-2" />
                      Clear
                    </Button>
                  )}
                </div>
              </CardContent>

              <FullscreenTimer
                isOpen={showFullscreen}
                onClose={() => setShowFullscreen(false)}
                selectedSubject={selectedSubject}
              />
            </Card>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

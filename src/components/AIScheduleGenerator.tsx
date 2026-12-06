'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  Clock3,
  Eraser,
  History,
  Lightbulb,
  Search,
  CalendarPlus,
  Trash2,
  X,
} from 'lucide-react';
import { GlassCard, GlassCardContent } from '@/components/dashboard/glass/GlassCard';
import { useGenerateSchedule, useSchedules, type Schedule } from '@/lib/queries';
import { useToast } from '@/components/ui/use-toast';
import {
  clearPromptHistory,
  loadPromptHistory,
  mergeHistory,
  removePromptFromHistory,
  savePromptToHistory,
  type PromptHistoryEntry,
} from '@/lib/schedulePromptHistory';
import { cn } from '@/lib/utils';

// Each example names subjects, topics and a time limit, which is what the
// planner needs; they double as a hint for how to write a request.
const PROMPT_SUGGESTIONS: Array<{ label: string; prompt: string }> = [
  {
    label: 'JEE revision',
    prompt: 'JEE revision: Physics (Mechanics), Chemistry (Organic), Maths (Integration). 50-minute blocks with 10-minute breaks.',
  },
  {
    label: 'NEET mix',
    prompt: 'NEET: Biology (Genetics), Chemistry (p-block), Physics (Optics). Start with the hardest topic.',
  },
  {
    label: 'UPSC, 4 hours',
    prompt: 'I have 4 hours free. UPSC GS: Polity, Modern History and Current Affairs.',
  },
  {
    label: 'Mock test tomorrow',
    prompt: 'Mock test tomorrow. Revise weak topics, one timed practice set, and stop by 10 PM.',
  },
  {
    label: 'DSA practice',
    prompt: 'DSA practice: Arrays, Binary Trees, Dynamic Programming. Two problems per topic.',
  },
];

interface AIScheduleGeneratorProps {
  onGenerated: (schedule: Schedule) => void;
  /** Shown when a plan already exists, so the user can back out of replanning. */
  onCancel?: () => void;
  selectedDate: string;
}

function formatDate(d: string) {
  try {
    return new Date(d + 'T00:00:00').toLocaleDateString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return d;
  }
}

function timeAgo(iso: string) {
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return '';
  const diff = Date.now() - t;
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export default function AIScheduleGenerator({ onGenerated, onCancel, selectedDate }: AIScheduleGeneratorProps) {
  const { toast } = useToast();
  const generate = useGenerateSchedule();
  const { data: pastSchedules = [] } = useSchedules();

  const [prompt, setPrompt] = useState('');
  const [showHistory, setShowHistory] = useState(false);
  const [historyFilter, setHistoryFilter] = useState('');
  const [localHistory, setLocalHistory] = useState<PromptHistoryEntry[]>([]);
  const [expandedHistory, setExpandedHistory] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    setLocalHistory(loadPromptHistory());
  }, []);

  const history = useMemo(
    () => mergeHistory(localHistory, pastSchedules),
    [localHistory, pastSchedules]
  );

  const filteredHistory = useMemo(() => {
    const q = historyFilter.trim().toLowerCase();
    if (!q) return history;
    return history.filter((e) => e.prompt.toLowerCase().includes(q));
  }, [history, historyFilter]);

  const visibleHistory = expandedHistory ? filteredHistory : filteredHistory.slice(0, 4);

  const loadIntoEditor = (entry: PromptHistoryEntry) => {
    // Intentionally only fills the editor — the user reviews/edits, then generates.
    setPrompt(entry.prompt);
    requestAnimationFrame(() => textareaRef.current?.focus());
  };

  const handleDeleteEntry = (entryPrompt: string) => {
    setLocalHistory(removePromptFromHistory(entryPrompt));
    // Server-derived entries can't be deleted from history alone; they disappear
    // only when the underlying schedule is deleted. Local removal still hides
    // duplicates via merge order, so keep the UX simple: just refresh.
  };

  const handleClearHistory = () => {
    setLocalHistory(clearPromptHistory());
    setHistoryFilter('');
    toast({ title: 'Prompt history cleared on this device.' });
  };

  const handleGenerate = async () => {
    if (!prompt.trim()) {
      toast({
        title: 'Describe what to plan first',
        description: 'Add a few details: subjects, available hours, breaks.',
        variant: 'destructive',
      });
      textareaRef.current?.focus();
      return;
    }
    try {
      const result = await generate.mutateAsync({ prompt: prompt.trim(), date: selectedDate });
      setLocalHistory(savePromptToHistory(prompt.trim(), selectedDate));
      onGenerated(result);
      toast({
        title: 'Plan ready',
        description: `${result.items.length} blocks for ${formatDate(selectedDate)}.`,
      });
    } catch (err: any) {
      toast({
        title: 'Could not make the plan',
        description: err?.message ?? 'Check your connection and try again.',
        variant: 'destructive',
      });
    }
  };

  const canGenerate = prompt.trim().length > 0 && !generate.isPending;

  return (
    <GlassCard className="overflow-hidden">
      <GlassCardContent className="space-y-4 p-4 sm:p-5">
        <div>
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <label htmlFor="schedule-prompt" className="text-sm font-medium">
              What do you want to study on {formatDate(selectedDate)}?
            </label>
            {prompt && (
              <button
                type="button"
                onClick={() => setPrompt('')}
                disabled={generate.isPending}
                className="inline-flex min-h-9 items-center gap-1 rounded-md px-2 text-xs text-muted-foreground hover:bg-secondary hover:text-foreground disabled:opacity-40"
              >
                <Eraser className="h-3.5 w-3.5" aria-hidden="true" />
                Clear
              </button>
            )}
          </div>
          <textarea
            id="schedule-prompt"
            ref={textareaRef}
            value={prompt}
            maxLength={2000}
            aria-describedby="schedule-prompt-hint"
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && canGenerate) {
                e.preventDefault();
                void handleGenerate();
              }
            }}
            placeholder="Subjects and topics, how long you have, and anything to avoid. For example: Physics optics and Maths calculus, free 4 PM to 9 PM, a break every hour."
            rows={4}
            disabled={generate.isPending}
            className={cn(
              'w-full resize-y rounded-lg border border-border bg-background px-3.5 py-3',
              'text-base leading-relaxed text-foreground placeholder:text-muted-foreground sm:text-sm',
              'focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring/30',
              'min-h-28 max-h-64 transition-colors',
              generate.isPending && 'cursor-not-allowed opacity-60'
            )}
          />
          <p id="schedule-prompt-hint" className="mt-1.5 text-xs text-muted-foreground">
            Fitted into your free hours. Ctrl or ⌘ + Enter also makes the plan.
          </p>
        </div>

        <div>
          <p className="mb-2 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <Lightbulb className="h-3.5 w-3.5" aria-hidden="true" />
            Start from an example
          </p>
          <div className="flex flex-wrap gap-2">
            {PROMPT_SUGGESTIONS.map((s) => (
              <button
                key={s.label}
                type="button"
                title={s.prompt}
                onClick={() =>
                  loadIntoEditor({ prompt: s.prompt, date: selectedDate, createdAt: new Date().toISOString(), source: 'local' })
                }
                disabled={generate.isPending}
                className="min-h-9 rounded-lg border border-border px-3 text-xs font-medium transition-colors hover:border-foreground/30 hover:bg-secondary disabled:opacity-50"
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              disabled={generate.isPending}
              className="h-11 rounded-lg border border-border px-4 text-sm font-medium transition-colors hover:bg-secondary disabled:opacity-50"
            >
              Keep current plan
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleGenerate()}
            disabled={!canGenerate}
            className={cn(
              'inline-flex h-11 items-center justify-center gap-2 rounded-lg px-5 text-sm font-semibold sm:min-w-44',
              'bg-primary text-primary-foreground transition-colors hover:bg-primary/90',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
              'disabled:cursor-not-allowed disabled:opacity-50'
            )}
          >
            {generate.isPending ? (
              <>
                <span
                  className="h-4 w-4 flex-shrink-0 animate-spin rounded-full border-2 border-primary-foreground/30 border-t-primary-foreground"
                  aria-hidden="true"
                />
                Making the plan…
              </>
            ) : (
              <>
                <CalendarPlus className="h-4 w-4" aria-hidden="true" />
                {onCancel ? 'Make a new plan' : 'Make the plan'}
              </>
            )}
          </button>
        </div>
        {generate.isPending && (
          <p className="text-right text-xs text-muted-foreground" role="status">
            Fitting blocks into your free hours. This usually takes a few seconds.
          </p>
        )}

        {/* History */}
        <div className="rounded-lg border border-border/60">
          <button
            type="button"
            onClick={() => setShowHistory((p) => !p)}
            className="flex min-h-11 w-full items-center gap-2 px-3.5 text-left"
            aria-expanded={showHistory}
          >
            <History className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            <span className="text-sm font-medium">Earlier requests</span>
            <span className="rounded bg-secondary px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground">
              {filteredHistory.length}
            </span>
            <ChevronDown className={cn('ml-auto h-4 w-4 text-muted-foreground transition-transform', showHistory && 'rotate-180')} aria-hidden="true" />
          </button>

          {showHistory && (
            <div className="border-t border-border/50 px-3.5 py-3">
              {history.length === 0 ? (
                <p className="rounded-md bg-muted/40 px-3 py-3 text-center text-xs text-muted-foreground">
                  Nothing yet. Requests you send are kept here so you can reuse them.
                </p>
              ) : (
                <>
                  <div className="mb-2.5 flex items-center gap-2">
                    <div className="relative flex-1">
                      <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground/60" />
                      <input
                        value={historyFilter}
                        onChange={(e) => setHistoryFilter(e.target.value)}
                        placeholder="Search earlier requests"
                        aria-label="Search earlier requests"
                        className="w-full rounded-md border border-border/60 bg-background py-1.5 pl-8 pr-7 text-xs focus:border-primary/60 focus:outline-none focus:ring-2 focus:ring-primary/15"
                      />
                      {historyFilter && (
                        <button
                          onClick={() => setHistoryFilter('')}
                          className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                          aria-label="Clear search"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={handleClearHistory}
                      title="Clear history on this device"
                      aria-label="Clear history on this device"
                      className="inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-[11px] font-medium text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">Clear</span>
                    </button>
                  </div>

                  {filteredHistory.length === 0 ? (
                    <p className="py-2 text-center text-xs text-muted-foreground">
                      No requests match “{historyFilter}”.
                    </p>
                  ) : (
                    <ul className="space-y-1.5">
                      {visibleHistory.map((entry) => (
                        <li
                          key={`${entry.createdAt}-${entry.prompt.slice(0, 24)}`}
                          className="flex items-start gap-2 rounded-md px-2 py-2 hover:bg-secondary"
                        >
                          <button
                            type="button"
                            onClick={() => loadIntoEditor(entry)}
                            title="Put this request back in the box above to edit it"
                            className="min-w-0 flex-1 text-left"
                          >
                            <span className="line-clamp-2 text-xs leading-relaxed text-foreground">
                              {entry.prompt}
                            </span>
                            <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground">
                              <span className="inline-flex items-center gap-1">
                                <Clock3 className="h-3 w-3" />
                                {timeAgo(entry.createdAt)}
                              </span>
                              {entry.date && <span>· for {formatDate(entry.date)}</span>}
                              {entry.source === 'schedule' && (
                                <span className="rounded bg-secondary px-1 py-px text-[11px]">past plan</span>
                              )}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteEntry(entry.prompt)}
                            title="Remove from this device"
                            aria-label="Remove this request from this device"
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}

                  {filteredHistory.length > 4 && (
                    <button
                      type="button"
                      onClick={() => setExpandedHistory((p) => !p)}
                      className="mt-2 w-full rounded-md py-1.5 text-center text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
                    >
                      {expandedHistory ? 'Show less' : `Show all ${filteredHistory.length}`}
                    </button>
                  )}
                  <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                    Picking a request puts it back in the box above. Nothing runs until you press Make the plan.
                  </p>
                </>
              )}
            </div>
          )}
        </div>
      </GlassCardContent>
    </GlassCard>
  );
}

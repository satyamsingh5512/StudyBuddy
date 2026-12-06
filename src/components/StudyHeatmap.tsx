import { useMemo } from 'react';
import {
  GlassCard as Card,
  GlassCardContent as CardContent,
  GlassCardHeader as CardHeader,
  GlassCardTitle as CardTitle,
} from '@/components/dashboard/glass';
import { CalendarDays } from 'lucide-react';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from './ui/tooltip';
import { QueryErrorState } from './QueryErrorState';
import { useTimerAnalytics } from '@/lib/queries';

const DAYS = 90;

interface HeatmapDay {
  date: string;
  minutes: number;
  level: 0 | 1 | 2 | 3 | 4;
}

/**
 * Levels are fixed minute bands rather than relative to the user's best day,
 * so the same colour always means the same amount of study.
 */
function levelFor(minutes: number): HeatmapDay['level'] {
  if (minutes <= 0) return 0;
  if (minutes < 30) return 1;
  if (minutes < 90) return 2;
  if (minutes < 180) return 3;
  return 4;
}

function formatMinutes(minutes: number): string {
  if (minutes <= 0) return 'No study';
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  if (h === 0) return `${m}m studied`;
  return m === 0 ? `${h}h studied` : `${h}h ${m}m studied`;
}

function formatDay(date: string): string {
  // Parse as a local date so "2026-12-06" is not shifted by the UTC offset.
  const [y, mo, d] = date.split('-').map(Number);
  return new Date(y, (mo || 1) - 1, d || 1).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
}

const LEVEL_CLASS: Record<HeatmapDay['level'], string> = {
  0: 'bg-foreground/10',
  1: 'bg-primary/30',
  2: 'bg-primary/50',
  3: 'bg-primary/75',
  4: 'bg-primary',
};

const LEGEND: Array<{ level: HeatmapDay['level']; label: string }> = [
  { level: 0, label: 'none' },
  { level: 1, label: 'under 30m' },
  { level: 2, label: '30-90m' },
  { level: 3, label: '1.5-3h' },
  { level: 4, label: '3h+' },
];

/** Focus-timer minutes per day for the last 90 days, from /timer/analytics. */
export default function StudyHeatmap() {
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const { data, isLoading, isError, refetch, isRefetching } = useTimerAnalytics(DAYS, timezone);

  const days = useMemo<HeatmapDay[]>(() => {
    const source = Array.isArray(data) ? data : [];
    return source
      .filter((raw) => typeof raw?.date === 'string')
      .map((raw) => {
        const hours = Number(raw.studyHours);
        const minutes = Number.isFinite(hours) && hours > 0 ? hours * 60 : 0;
        return { date: raw.date as string, minutes, level: levelFor(minutes) };
      });
  }, [data]);

  const weeks = useMemo(() => {
    const chunks: HeatmapDay[][] = [];
    for (let i = 0; i < days.length; i += 7) chunks.push(days.slice(i, i + 7));
    return chunks;
  }, [days]);

  const activeDays = days.filter((d) => d.minutes > 0).length;

  return (
    <Card className="overflow-hidden">
      <CardHeader className="pb-3 border-b border-border/50 flex flex-row items-center justify-between gap-3">
        <CardTitle className="text-sm font-semibold tracking-tight flex items-center gap-2">
          <CalendarDays className="h-4 w-4 text-primary" aria-hidden="true" />
          Days studied
        </CardTitle>
        <p className="text-xs text-muted-foreground font-mono">
          {isLoading || isError ? `Last ${DAYS} days` : `${activeDays} of ${days.length} days`}
        </p>
      </CardHeader>
      <CardContent className="pt-4 pb-4">
        {isError ? (
          <QueryErrorState
            title="Could not load your study days"
            onRetry={refetch}
            retrying={isRefetching}
          />
        ) : isLoading ? (
          <div className="h-[118px] rounded-lg bg-muted animate-pulse" aria-label="Loading study days" />
        ) : (
          <>
            <div className="overflow-x-auto scrollbar-thin scrollbar-thumb-muted scrollbar-track-transparent">
              <TooltipProvider delayDuration={50}>
                <div className="flex gap-1 min-w-max p-1">
                  {weeks.map((week, weekIndex) => (
                    <div key={`week-${weekIndex}`} className="flex flex-col gap-1">
                      {week.map((day) => {
                        const label = `${formatMinutes(day.minutes)} on ${formatDay(day.date)}`;
                        return (
                          <Tooltip key={day.date}>
                            <TooltipTrigger asChild>
                              <div
                                tabIndex={0}
                                role="img"
                                aria-label={label}
                                className={`w-3 h-3 rounded-[3px] outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 ${LEVEL_CLASS[day.level]}`}
                              />
                            </TooltipTrigger>
                            <TooltipContent
                              side="top"
                              className="text-xs font-mono bg-background border border-border text-foreground px-3 py-2 z-50"
                            >
                              <p>{label}</p>
                            </TooltipContent>
                          </Tooltip>
                        );
                      })}
                    </div>
                  ))}
                </div>
              </TooltipProvider>
            </div>

            {activeDays === 0 ? (
              <p className="mt-4 text-sm text-muted-foreground">
                Nothing logged yet. Each focus session you finish fills in its day here.
              </p>
            ) : (
              <ul
                className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1 mt-4 text-xs font-mono text-muted-foreground"
                aria-label="Colour key"
              >
                {LEGEND.map(({ level, label }) => (
                  <li key={level} className="flex items-center gap-1">
                    <span className={`w-3 h-3 rounded-[2px] ${LEVEL_CLASS[level]}`} aria-hidden="true" />
                    {label}
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

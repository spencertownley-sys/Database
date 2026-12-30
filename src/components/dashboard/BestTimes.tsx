import { format, parseISO } from "date-fns";
import { ALL_DAY_SLOT, STATUS_META, UNFILLED_META, formatTimeSlot } from "@/lib/constants";
import { addMinutesToSlot, type BestTime } from "@/lib/best-times";
import { cn } from "@/lib/utils";

function whenLabel(best: BestTime, slotMinutes: number): { day: string; time: string | null } {
  const day = format(parseISO(best.date), "EEE, MMM d");
  if (best.slots[0] === ALL_DAY_SLOT) return { day, time: null };
  const start = best.slots[0];
  const end = addMinutesToSlot(best.slots[best.slots.length - 1], slotMinutes);
  return { day, time: `${formatTimeSlot(start)} – ${formatTimeSlot(end)}` };
}

function NameLine({ label, dotClass, names }: { label: string; dotClass: string; names: string[] }) {
  if (names.length === 0) return null;
  return (
    <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
      <span className={cn("mt-1 h-2 w-2 shrink-0 rounded-full", dotClass)} aria-hidden />
      <span>
        <span className="font-medium text-foreground">{label}:</span> {names.join(", ")}
      </span>
    </p>
  );
}

/** Band leader: the top-ranked times, with who can't make each one or hasn't answered. */
export function BestTimes({
  bestTimes,
  memberCount,
  slotMinutes,
  runNote,
}: {
  bestTimes: BestTime[];
  memberCount: number;
  slotMinutes: number;
  /** Optional line explaining what a "time" means here, e.g. "2-hour windows". */
  runNote?: string | null;
}) {
  if (bestTimes.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        No upcoming time works for anyone yet. As members mark when they&apos;re free, the best
        options show up here.
      </p>
    );
  }

  return (
    <div className="space-y-3">
      {runNote && <p className="text-xs text-muted-foreground">{runNote}</p>}
      <ol className="divide-y rounded-lg border">
        {bestTimes.map((best, i) => {
          const { day, time } = whenLabel(best, slotMinutes);
          const everyone = best.canMakeIt === memberCount;
          return (
            <li key={`${best.date}-${best.slots[0]}`} className="flex flex-col gap-2 p-3 sm:flex-row sm:items-start sm:gap-4">
              <div className="flex min-w-0 flex-1 items-start gap-3">
                <span
                  className={cn(
                    "flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold",
                    i === 0 ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"
                  )}
                >
                  {i + 1}
                </span>
                <div className="min-w-0 space-y-1">
                  <p className="font-medium leading-6">
                    {day}
                    {time && (
                      <span className="block whitespace-nowrap text-muted-foreground sm:inline">
                        <span className="hidden sm:inline"> · </span>
                        {time}
                      </span>
                    )}
                  </p>
                  <NameLine label="Can't" dotClass={STATUS_META.conflict.dotClass} names={best.conflictNames} />
                  <NameLine label="Maybe" dotClass={STATUS_META.maybe.dotClass} names={best.maybeNames} />
                  <NameLine label="No answer" dotClass={UNFILLED_META.dotClass} names={best.unfilledNames} />
                </div>
              </div>
              <div className="pl-9 text-sm sm:pl-0 sm:text-right">
                <p className={cn("font-semibold", everyone && "text-emerald-700 dark:text-emerald-400")}>
                  {everyone ? "Everyone" : `${best.canMakeIt} of ${memberCount}`} can make it
                </p>
                {best.preferred > 0 && (
                  <p className="text-xs text-muted-foreground">{best.preferred} prefer it</p>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

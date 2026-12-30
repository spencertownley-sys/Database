"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { format, parseISO } from "date-fns";
import { setAvailabilityBulk, type AvailabilityUpdate } from "@/app/actions/availability";
import { ALL_DAY_SLOT, AVAILABILITY_STATUSES, STATUS_META, UNFILLED_META, formatTimeSlot } from "@/lib/constants";
import { buildGridLayout, calendarDayLabel, type GridCell, type GridLayout } from "@/lib/grid-layout";
import type { AvailabilityStatus, DateColumn, MemberGrid } from "@/types";
import { Button } from "@/components/ui/button";
import { WeekStartSelect, useWeekStart } from "@/components/availability/WeekStartSelect";
import { useToast } from "@/components/ui/use-toast";
import { cn } from "@/lib/utils";

/** "unset" is a UI-only tool — painting with it clears cells instead of setting a status. */
type Tool = AvailabilityStatus | "unset";

/**
 * A position in the grid. r = -1 is the column-header row and c = -1 the
 * row-label column; both are part of the keyboard grid so arrow keys reach
 * the "fill this row/column" buttons too.
 */
interface CellPos {
  r: number;
  c: number;
}

/** How long a finger must rest on a cell before a drag paints instead of scrolling. */
const LONG_PRESS_MS = 250;
/** How far a pointer may drift before a press counts as a drag (or, for a finger, a scroll). */
const MOVE_TOLERANCE_PX = 8;
/** Distance from the grid's left/right edge where a paint drag scrolls it. */
const EDGE_ZONE_PX = 40;

interface Gesture {
  pointerId: number;
  touch: boolean;
  origin: CellPos;
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
  moved: boolean;
  painting: boolean;
  timer: number;
}

function cellTitle(cell: GridCell): string {
  const day = format(parseISO(cell.date), "EEE, MMM d");
  return cell.slot === ALL_DAY_SLOT ? day : `${day} ${formatTimeSlot(cell.slot)}`;
}

/** Every position in the layout that holds a date. */
function answerablePositions(layout: GridLayout): CellPos[] {
  const positions: CellPos[] = [];
  layout.cells.forEach((row, r) => row.forEach((cell, c) => cell && positions.push({ r, c })));
  return positions;
}

function cellPosFromElement(el: Element | null): CellPos | null {
  const cellEl = el?.closest<HTMLElement>("[data-cell]");
  if (!cellEl) return null;
  return { r: Number(cellEl.dataset.r), c: Number(cellEl.dataset.c) };
}

function isNavigable(layout: GridLayout, r: number, c: number): boolean {
  if (r === -1 && c === -1) return false;
  if (r === -1) return c >= 0 && c < layout.cols.length;
  if (c === -1) return r >= 0 && r < layout.rows.length;
  return !!layout.cells[r]?.[c];
}

/** The next keyboard-reachable position from `from` in direction (dr, dc), skipping empty calendar slots. */
function step(layout: GridLayout, from: CellPos, dr: number, dc: number): CellPos | null {
  let { r, c } = from;
  for (;;) {
    r += dr;
    c += dc;
    if (r < -1 || r >= layout.rows.length || c < -1 || c >= layout.cols.length) return null;
    if (isNavigable(layout, r, c)) return { r, c };
  }
}

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

export function DateAvailabilityGrid({
  slug,
  token,
  dateColumns,
  timeSlots,
  initialGrid,
  today,
}: {
  slug: string;
  token: string;
  dateColumns: DateColumn[];
  timeSlots: string[];
  initialGrid: MemberGrid;
  /** yyyy-MM-dd in the band's timezone; earlier dates are greyed out and can't be changed. */
  today: string;
}) {
  const { toast } = useToast();
  const [savedGrid, setSavedGrid] = useState<MemberGrid>(initialGrid);
  const [localGrid, setLocalGrid] = useState<MemberGrid>(initialGrid);
  const [activeStatus, setActiveStatus] = useState<Tool>("available");
  const [saving, setSaving] = useState(false);
  const [weekStart, setWeekStart] = useWeekStart();
  const layout = useMemo(
    () => buildGridLayout(dateColumns, timeSlots, weekStart),
    [dateColumns, timeSlots, weekStart]
  );

  // The window pointer listeners are registered once, so they read through refs.
  const layoutRef = useRef(layout);
  const activeStatusRef = useRef(activeStatus);
  const todayRef = useRef(today);
  useEffect(() => {
    layoutRef.current = layout;
  }, [layout]);
  useEffect(() => {
    activeStatusRef.current = activeStatus;
  }, [activeStatus]);
  useEffect(() => {
    todayRef.current = today;
  }, [today]);

  const scrollerRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const gestureRef = useRef<Gesture | null>(null);
  const rafRef = useRef(0);
  const [drag, setDrag] = useState<{ start: CellPos; end: CellPos } | null>(null);
  const dragRef = useRef<{ start: CellPos; end: CellPos } | null>(null);
  function setDragBoth(next: { start: CellPos; end: CellPos } | null) {
    dragRef.current = next;
    setDrag(next);
  }

  const isPastDate = (date: string) => date < today;

  // Roving tabindex: the grid is a single tab stop; arrow keys move within it.
  // It starts on the first date that hasn't passed.
  const firstOpenPos = (): CellPos => {
    const all = answerablePositions(layout);
    return all.find(({ r, c }) => !isPastDate(layout.cells[r][c]!.date)) ?? all[0] ?? { r: 0, c: -1 };
  };
  const [focusPos, setFocusPos] = useState<CellPos>(firstOpenPos);
  const rovingPos = isNavigable(layout, focusPos.r, focusPos.c) ? focusPos : firstOpenPos();

  // Edge fades show when the grid can scroll sideways.
  const [edges, setEdges] = useState({ left: false, right: false });
  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const update = () => {
      const left = el.scrollLeft > 1;
      const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
      setEdges((prev) => (prev.left === left && prev.right === right ? prev : { left, right }));
    };
    update();
    el.addEventListener("scroll", update, { passive: true });
    const observer = new ResizeObserver(update);
    observer.observe(el);
    if (gridRef.current) observer.observe(gridRef.current);
    return () => {
      el.removeEventListener("scroll", update);
      observer.disconnect();
    };
  }, [layout]);

  function getStatus(grid: MemberGrid, date: string, slot: string): AvailabilityStatus | null {
    return grid[date]?.[slot] ?? null;
  }

  /** Applies `paint` to every answerable, not-yet-passed cell in `cells`. */
  function setCells(cells: CellPos[], paint: Tool) {
    const value: AvailabilityStatus | null = paint === "unset" ? null : paint;
    setLocalGrid((prev) => {
      const next: MemberGrid = { ...prev };
      for (const { r, c } of cells) {
        const cell = layoutRef.current.cells[r]?.[c];
        if (!cell || cell.date < todayRef.current) continue;
        next[cell.date] = { ...next[cell.date], [cell.slot]: value };
      }
      return next;
    });
  }

  function commitRectFill(start: CellPos, end: CellPos, status: Tool) {
    const cells: CellPos[] = [];
    for (let r = Math.min(start.r, end.r); r <= Math.max(start.r, end.r); r++) {
      for (let c = Math.min(start.c, end.c); c <= Math.max(start.c, end.c); c++) {
        cells.push({ r, c });
      }
    }
    setCells(cells, status);
  }

  /** Width of the sticky row-label column, which the grid scrolls underneath. */
  function labelWidth(): number {
    return gridRef.current?.querySelector<HTMLElement>('[data-r="0"][data-c="-1"]')?.offsetWidth ?? 0;
  }

  /**
   * The cell under a point, with the point clamped into the grid's visible
   * body — so a drag that wanders past the grid's edge keeps tracking the
   * nearest row or column instead of dropping out.
   */
  function hitTest(x: number, y: number): CellPos | null {
    const scroller = scrollerRef.current;
    const grid = gridRef.current;
    if (!scroller || !grid) return null;
    const scrollRect = scroller.getBoundingClientRect();
    const gridRect = grid.getBoundingClientRect();
    const headerHeight = grid.querySelector<HTMLElement>('[data-r="-1"]')?.offsetHeight ?? 0;
    // The grid element is only as wide as the scroller (its columns overflow it), so clamp x to the scroller.
    const cx = clamp(x, scrollRect.left + labelWidth() + 1, scrollRect.right - 2);
    const cy = clamp(
      y,
      Math.max(gridRect.top + headerHeight + 1, 0),
      Math.min(gridRect.bottom - 2, window.innerHeight - 1)
    );
    return cellPosFromElement(document.elementFromPoint(cx, cy));
  }

  function extendDrag(pos: CellPos | null) {
    const current = dragRef.current;
    if (!pos || !current) return;
    if (pos.r === current.end.r && pos.c === current.end.c) return;
    setDragBoth({ start: current.start, end: pos });
  }

  /** While painting, a pointer held near the grid's left/right edge scrolls it. */
  function autoScrollTick() {
    const g = gestureRef.current;
    const scroller = scrollerRef.current;
    if (!g?.painting || !scroller) {
      rafRef.current = 0;
      return;
    }
    if (g.moved) {
      const rect = scroller.getBoundingClientRect();
      const leftEdge = rect.left + labelWidth();
      let dx = 0;
      if (g.lastX < leftEdge + EDGE_ZONE_PX) dx = -(leftEdge + EDGE_ZONE_PX - g.lastX) / 3;
      else if (g.lastX > rect.right - EDGE_ZONE_PX) dx = (g.lastX - (rect.right - EDGE_ZONE_PX)) / 3;
      dx = clamp(dx, -20, 20);
      if (Math.abs(dx) >= 1) scroller.scrollLeft += dx;
      // Re-check every frame: the cells under a resting pointer change as the grid scrolls.
      extendDrag(hitTest(g.lastX, g.lastY));
    }
    rafRef.current = requestAnimationFrame(autoScrollTick);
  }

  function startPainting(g: Gesture) {
    g.painting = true;
    setDragBoth({ start: g.origin, end: g.origin });
    if (g.touch) navigator.vibrate?.(10);
    if (!rafRef.current) rafRef.current = requestAnimationFrame(autoScrollTick);
  }

  function endGesture() {
    const g = gestureRef.current;
    if (g) window.clearTimeout(g.timer);
    gestureRef.current = null;
    setDragBoth(null);
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = 0;
  }

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (!e.isPrimary || (e.pointerType === "mouse" && e.button !== 0)) return;
    const pos = cellPosFromElement(e.target as Element);
    if (!pos || !layout.cells[pos.r]?.[pos.c]) return;
    endGesture();
    setFocusPos(pos);
    const g: Gesture = {
      pointerId: e.pointerId,
      touch: e.pointerType === "touch",
      origin: pos,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      moved: false,
      painting: false,
      timer: 0,
    };
    gestureRef.current = g;
    if (g.touch) {
      // A finger only paints after resting briefly, so a swipe still scrolls.
      g.timer = window.setTimeout(() => {
        if (gestureRef.current === g) startPainting(g);
      }, LONG_PRESS_MS);
    } else {
      // Keep receiving the release even if the mouse leaves the window.
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Not capturable — window listeners still see a release inside the page.
      }
      startPainting(g);
    }
  }

  useEffect(() => {
    function handleMove(e: PointerEvent) {
      const g = gestureRef.current;
      if (!g || e.pointerId !== g.pointerId) return;
      g.lastX = e.clientX;
      g.lastY = e.clientY;
      if (Math.hypot(e.clientX - g.startX, e.clientY - g.startY) > MOVE_TOLERANCE_PX) g.moved = true;
      if (!g.painting) {
        // A finger that moves before the long press is scrolling — leave it to the browser.
        if (g.touch && g.moved) endGesture();
        return;
      }
      extendDrag(hitTest(e.clientX, e.clientY));
    }

    function handleUp(e: PointerEvent) {
      const g = gestureRef.current;
      if (!g || e.pointerId !== g.pointerId) return;
      const d = dragRef.current;
      if (g.painting && d) {
        commitRectFill(d.start, d.end, activeStatusRef.current);
      } else if (g.touch && !g.moved) {
        setCells([g.origin], activeStatusRef.current); // a quick tap
      }
      endGesture();
    }

    function handleCancel(e: PointerEvent) {
      const g = gestureRef.current;
      if (!g || e.pointerId !== g.pointerId) return;
      const d = dragRef.current;
      if (g.painting && d) commitRectFill(d.start, d.end, activeStatusRef.current);
      endGesture();
    }

    // While a finger paints, stop the page and grid scrolling under it. This
    // needs a non-passive native listener; React's touch listeners are passive.
    function handleTouchMove(e: TouchEvent) {
      if (gestureRef.current?.painting && e.cancelable) e.preventDefault();
    }

    const scroller = scrollerRef.current;
    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", handleCancel);
    scroller?.addEventListener("touchmove", handleTouchMove, { passive: false });
    return () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleCancel);
      scroller?.removeEventListener("touchmove", handleTouchMove);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleKeyDown(e: React.KeyboardEvent) {
    const target = (e.target as Element).closest<HTMLElement>("[data-nav]");
    if (!target) return;
    const from = { r: Number(target.dataset.r), c: Number(target.dataset.c) };
    const all = answerablePositions(layout);
    let next: CellPos | null = null;
    switch (e.key) {
      case "ArrowRight":
        next = step(layout, from, 0, 1);
        break;
      case "ArrowLeft":
        next = step(layout, from, 0, -1);
        break;
      case "ArrowDown":
        next = step(layout, from, 1, 0);
        break;
      case "ArrowUp":
        next = step(layout, from, -1, 0);
        break;
      case "Home":
        next = e.ctrlKey ? all[0] ?? null : step(layout, { r: from.r, c: -2 }, 0, 1);
        break;
      case "End":
        next = e.ctrlKey ? all[all.length - 1] ?? null : step(layout, { r: from.r, c: layout.cols.length }, 0, -1);
        break;
      default:
        return;
    }
    e.preventDefault();
    if (!next) return;
    setFocusPos(next);
    gridRef.current?.querySelector<HTMLElement>(`[data-nav][data-r="${next.r}"][data-c="${next.c}"]`)?.focus();
  }

  const activeToolLabel = activeStatus === "unset" ? "Eraser" : STATUS_META[activeStatus].label;

  function isInDragRect(r: number, c: number): boolean {
    if (!drag) return false;
    const { start, end } = drag;
    return (
      r >= Math.min(start.r, end.r) &&
      r <= Math.max(start.r, end.r) &&
      c >= Math.min(start.c, end.c) &&
      c <= Math.max(start.c, end.c)
    );
  }

  function fillAll() {
    setCells(answerablePositions(layout), activeStatus);
  }

  function fillRow(r: number) {
    setCells(layout.cols.map((_, c) => ({ r, c })), activeStatus);
  }

  function fillColumn(c: number) {
    setCells(layout.rows.map((_, r) => ({ r, c })), activeStatus);
  }

  function fillRemaining() {
    const cells = answerablePositions(layout).filter(({ r, c }) => {
      const cell = layout.cells[r][c]!;
      return !getStatus(localGrid, cell.date, cell.slot);
    });
    setCells(cells, activeStatus);
  }

  /** Marks every cell — including previously saved ones — to be cleared on next save. */
  function clearAllCells() {
    setCells(answerablePositions(layout), "unset");
  }

  function clearPendingChanges() {
    setLocalGrid(savedGrid);
  }

  const dirtyUpdates = useMemo<AvailabilityUpdate[]>(() => {
    const updates: AvailabilityUpdate[] = [];
    for (const row of layout.cells) {
      for (const cell of row) {
        if (!cell) continue;
        const local = getStatus(localGrid, cell.date, cell.slot);
        const saved = getStatus(savedGrid, cell.date, cell.slot);
        if (local !== saved) {
          updates.push({ date: cell.date, timeSlot: cell.slot, status: local });
        }
      }
    }
    return updates;
  }, [localGrid, savedGrid, layout]);
  const hasUnsaved = dirtyUpdates.length > 0;

  // Warn before a reload or tab close throws away unsaved edits.
  useEffect(() => {
    if (!hasUnsaved) return;
    function handleBeforeUnload(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = "";
    }
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [hasUnsaved]);

  async function handleSave() {
    if (dirtyUpdates.length === 0) return;
    setSaving(true);
    const result = await setAvailabilityBulk(slug, token, dirtyUpdates);
    setSaving(false);
    if (!result.ok) {
      toast({ title: "Couldn't save", description: result.error, variant: "destructive" });
      return;
    }
    setSavedGrid(localGrid);
    toast({ title: "Saved", description: "Your availability is up to date." });
  }

  const answerable = answerablePositions(layout).map(({ r, c }) => layout.cells[r][c]!);
  const pastCount = answerable.filter((cell) => isPastDate(cell.date)).length;
  const allPast = answerable.length > 0 && pastCount === answerable.length;

  const touchTall = "[@media(pointer:coarse)]:min-h-10";
  const slots = layout.kind === "slots";

  return (
    <div>
      {!allPast && (
        <>
          <div className="mb-4 flex flex-wrap items-center gap-2">
            {AVAILABILITY_STATUSES.map((status) => (
              <button
                key={status}
                type="button"
                aria-pressed={activeStatus === status}
                onClick={() => setActiveStatus(status)}
                className={cn(
                  "rounded-md border px-3 py-1.5 text-xs font-medium transition-colors",
                  touchTall,
                  activeStatus === status
                    ? cn(STATUS_META[status].cellClass, "border-transparent")
                    : "hover:bg-muted"
                )}
              >
                {STATUS_META[status].label}
              </button>
            ))}
            <button
              type="button"
              aria-pressed={activeStatus === "unset"}
              onClick={() => setActiveStatus("unset")}
              title="Eraser — clears cells back to not-yet-answered"
              className={cn(
                "rounded-md border px-3 py-1.5 text-xs font-medium transition-colors",
                touchTall,
                activeStatus === "unset"
                  ? cn(UNFILLED_META.cellClass, "border-foreground/40")
                  : "hover:bg-muted"
              )}
            >
              Eraser
            </button>
            <p className="w-full text-xs text-muted-foreground">
              <span className="font-medium text-foreground">{activeToolLabel}</span> selected —{" "}
              <span className="[@media(pointer:coarse)]:hidden">click a cell or drag across several</span>
              <span className="hidden [@media(pointer:coarse)]:inline">
                tap a cell, or press and hold, then drag across several
              </span>
              {activeStatus === "unset" ? " to clear them." : ". Use Eraser to clear."}
            </p>
          </div>

          <div className="mb-3 flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" className={touchTall} onClick={fillAll}>
              Fill all
            </Button>
            <Button type="button" variant="outline" size="sm" className={touchTall} onClick={fillRemaining}>
              Fill remaining
            </Button>
            <Button type="button" variant="outline" size="sm" className={touchTall} onClick={clearAllCells}>
              Clear all
            </Button>
          </div>
        </>
      )}

      {pastCount > 0 && (
        <p className="mb-2 rounded-md border bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
          {allPast
            ? "These dates have passed, so there's nothing left to mark."
            : "Greyed-out dates have passed and can't be changed."}
        </p>
      )}

      {layout.kind === "weeks" && (
        <div className="mb-2 flex justify-end">
          <WeekStartSelect value={weekStart} onChange={setWeekStart} />
        </div>
      )}

      <div
        className={cn(
          "relative",
          slots
            ? "[--col-w:52px] [--label-w:64px] sm:[--col-w:64px] sm:[--label-w:120px]"
            : "[--col-w:30px] [--label-w:64px]"
        )}
      >
        {/* Positioned so the cells' absolutely-positioned sr-only labels stay inside the scroller. */}
        <div ref={scrollerRef} className="relative overflow-x-auto rounded-lg border">
          <div
            ref={gridRef}
            role="group"
            aria-label="Availability grid. Arrow keys move between cells; Space or Enter marks one."
            onPointerDown={handlePointerDown}
            onKeyDown={handleKeyDown}
            onContextMenu={(e) => {
              if (gestureRef.current?.touch) e.preventDefault();
            }}
            // w-max: the grid box must span every column, or the sticky row labels
            // (bounded by it) scroll away on long events.
            className="grid w-max min-w-full select-none [-webkit-touch-callout:none]"
            style={{ gridTemplateColumns: `var(--label-w) repeat(${layout.cols.length}, minmax(var(--col-w), 1fr))` }}
          >
            <div className="sticky left-0 z-10 border-b border-r bg-card" />
            {layout.cols.map((col, c) => {
              const pastCol = slots && isPastDate(col.key);
              return (
                <button
                  key={col.key}
                  type="button"
                  data-nav=""
                  data-r={-1}
                  data-c={c}
                  tabIndex={rovingPos.r === -1 && rovingPos.c === c ? 0 : -1}
                  onFocus={() => setFocusPos({ r: -1, c })}
                  onClick={() => !pastCol && fillColumn(c)}
                  aria-disabled={pastCol || undefined}
                  title={
                    pastCol
                      ? `${col.title} has passed`
                      : layout.kind === "weeks"
                        ? `Fill every ${col.title} with ${activeToolLabel}`
                        : `Fill ${col.title} with ${activeToolLabel}`
                  }
                  className={cn(
                    "flex flex-col items-center justify-center border-b border-l bg-card px-1 py-1.5 text-center text-[11px] font-medium text-muted-foreground",
                    pastCol ? "cursor-default opacity-50" : "hover:bg-muted"
                  )}
                >
                  <span>{col.primary}</span>
                  {col.secondary && <span>{col.secondary}</span>}
                  {col.dayLabel && (
                    <span className="mt-0.5 rounded bg-primary/10 px-1 text-[10px] font-semibold text-primary">
                      {col.dayLabel}
                    </span>
                  )}
                </button>
              );
            })}

            {layout.rows.map((row, r) => (
              <div key={row.key} className="contents">
                <button
                  type="button"
                  data-nav=""
                  data-r={r}
                  data-c={-1}
                  tabIndex={rovingPos.r === r && rovingPos.c === -1 ? 0 : -1}
                  onFocus={() => setFocusPos({ r, c: -1 })}
                  onClick={() => fillRow(r)}
                  title={
                    layout.kind === "weeks"
                      ? `Fill the ${row.title.toLowerCase()} with ${activeToolLabel}`
                      : `Fill ${row.title} with ${activeToolLabel}`
                  }
                  className={cn(
                    "sticky left-0 z-10 flex items-center justify-end border-b border-r bg-card py-2 text-right font-medium text-muted-foreground hover:bg-muted",
                    layout.kind === "weeks" ? "px-1.5 text-[10px] leading-tight" : "px-2 text-[11px]"
                  )}
                >
                  {row.compact && row.compact !== row.primary ? (
                    <>
                      <span className="sm:hidden">{row.compact}</span>
                      <span className="hidden sm:inline">{row.primary}</span>
                    </>
                  ) : (
                    row.primary
                  )}
                </button>
                {layout.cols.map((col, c) => {
                  const cell = layout.cells[r][c];
                  if (!cell) {
                    return (
                      <div
                        key={`${row.key}-${col.key}`}
                        data-cell=""
                        data-r={r}
                        data-c={c}
                        className="border-b border-l bg-muted/40"
                      />
                    );
                  }
                  const status = localGrid[cell.date]?.[cell.slot];
                  const meta = status ? STATUS_META[status] : UNFILLED_META;
                  const past = isPastDate(cell.date);
                  const label = `${cellTitle(cell)}: ${meta.label}${past ? " (passed)" : ""}`;
                  return (
                    <button
                      key={`${cell.date}-${cell.slot}`}
                      type="button"
                      data-cell=""
                      data-nav=""
                      data-r={r}
                      data-c={c}
                      tabIndex={rovingPos.r === r && rovingPos.c === c ? 0 : -1}
                      onFocus={() => setFocusPos({ r, c })}
                      // Pointer painting happens in the pointer handlers; this only
                      // handles keyboard and assistive-tech activation (detail 0).
                      onClick={(e) => e.detail === 0 && setCells([{ r, c }], activeStatus)}
                      aria-disabled={past || undefined}
                      title={label}
                      aria-label={label}
                      className={cn(
                        "touch-manipulation border-b border-l text-[10px] font-medium transition-colors",
                        layout.kind === "weeks" ? "flex h-12 flex-col items-center justify-center gap-0.5" : "h-9",
                        meta.cellClass,
                        past && "cursor-not-allowed opacity-35 saturate-50",
                        !past && isInDragRect(r, c) && "ring-2 ring-inset ring-foreground/60"
                      )}
                    >
                      {layout.kind === "weeks" ? (
                        <>
                          <span className="text-[11px] font-semibold sm:text-xs">{calendarDayLabel(cell.date)}</span>
                          {cell.dayLabel && (
                            <span className="max-w-full truncate px-0.5 text-[9px] font-semibold">
                              {cell.dayLabel}
                            </span>
                          )}
                          <span className="sr-only">{meta.label}</span>
                        </>
                      ) : (
                        <span className="sr-only">{meta.label}</span>
                      )}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
        <div
          aria-hidden
          className={cn(
            "pointer-events-none absolute inset-y-px left-[calc(var(--label-w)+1px)] w-6 bg-gradient-to-r from-card to-transparent transition-opacity",
            edges.left ? "opacity-100" : "opacity-0"
          )}
        />
        <div
          aria-hidden
          className={cn(
            "pointer-events-none absolute inset-y-px right-px w-8 rounded-r-lg bg-gradient-to-l from-card to-transparent transition-opacity",
            edges.right ? "opacity-100" : "opacity-0"
          )}
        />
      </div>
      {(edges.left || edges.right) && (
        <p className="mt-1.5 text-right text-[11px] text-muted-foreground">
          <span className="[@media(pointer:coarse)]:hidden">Scroll sideways for more dates</span>
          <span className="hidden [@media(pointer:coarse)]:inline">Swipe sideways for more dates</span>
        </p>
      )}

      {hasUnsaved ? (
        <div
          role="region"
          aria-label="Unsaved changes"
          className="sticky bottom-0 z-20 -mx-4 mt-3 flex items-center gap-2 border-t bg-card/95 px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 shadow-[0_-6px_12px_-8px_rgba(0,0,0,0.15)] backdrop-blur sm:-mx-6 sm:px-6"
        >
          <span className="text-sm font-medium">
            {dirtyUpdates.length} unsaved change{dirtyUpdates.length === 1 ? "" : "s"}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className={cn("ml-auto", touchTall)}
            onClick={clearPendingChanges}
            disabled={saving}
          >
            Discard
          </Button>
          <Button type="button" size="sm" className={touchTall} onClick={handleSave} disabled={saving}>
            {saving ? "Saving…" : "Save"}
          </Button>
        </div>
      ) : (
        !allPast && <p className="mt-3 text-right text-xs text-muted-foreground">No unsaved changes</p>
      )}
    </div>
  );
}

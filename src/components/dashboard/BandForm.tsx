"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { format, addDays } from "date-fns";
import { createBand, previewHiddenResponses, updateBandSettings } from "@/app/actions/bands";
import {
  MAX_DESCRIPTION_LENGTH,
  MAX_LOCATION_LENGTH,
  MAX_NAME_LENGTH,
  validateSettings,
  type BandSettingsInput,
} from "@/lib/band-validation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DAYS_OF_WEEK,
  LOCATION_TYPES,
  SCHEDULE_TYPES,
  TIMEZONES,
  crossesMidnight,
  formatTimeSlot,
  type LocationType,
  type ScheduleType,
} from "@/lib/constants";
import { cn } from "@/lib/utils";

/** Settings that decide which boxes are on the grid; changing one can hide saved answers. */
const GRID_FIELDS = [
  "scheduleType",
  "startDate",
  "endDate",
  "activeDays",
  "timeSlotStart",
  "timeSlotEnd",
  "timeSlotMinutes",
] as const satisfies readonly (keyof BandSettingsInput)[];

function gridChanged(a: BandSettingsInput, b: BandSettingsInput): boolean {
  return GRID_FIELDS.some((key) => JSON.stringify(a[key]) !== JSON.stringify(b[key]));
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

function defaultValues(): BandSettingsInput {
  const today = new Date();
  return {
    name: "",
    description: "",
    scheduleType: "date_time",
    startDate: format(today, "yyyy-MM-dd"),
    endDate: format(addDays(today, 27), "yyyy-MM-dd"),
    activeDays: [0, 1, 2, 3, 4, 5, 6],
    timeSlotStart: "17:00",
    timeSlotEnd: "22:00",
    timeSlotMinutes: 60,
    eventDurationMinutes: 120,
    location: "",
    locationType: "tbd",
    timezone: "America/New_York",
  };
}

export function BandForm({
  mode,
  bandId,
  initialValues,
}: {
  mode: "create" | "edit";
  bandId?: string;
  initialValues?: BandSettingsInput;
}) {
  const router = useRouter();
  const [values, setValues] = useState<BandSettingsInput>(initialValues ?? defaultValues());
  const [errors, setErrors] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [hidden, setHidden] = useState<{ responses: number; members: number } | null>(null);

  function update<K extends keyof BandSettingsInput>(key: K, value: BandSettingsInput[K]) {
    setValues((prev) => ({ ...prev, [key]: value }));
  }

  function toggleDay(day: number) {
    setValues((prev) => {
      const has = prev.activeDays.includes(day);
      const activeDays = has
        ? prev.activeDays.filter((d) => d !== day)
        : [...prev.activeDays, day].sort((a, b) => a - b);
      return { ...prev, activeDays };
    });
  }

  async function save() {
    setLoading(true);
    const result =
      mode === "create" ? await createBand(values) : await updateBandSettings(bandId!, values);
    setLoading(false);
    if (!result.ok) {
      setHidden(null);
      setErrors([result.error]);
      return;
    }
    router.push(`/dashboard/bands/${result.data!.id}`);
    router.refresh();
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const clientErrors = validateSettings(values);
    if (clientErrors.length > 0) {
      setErrors(clientErrors);
      return;
    }
    setErrors([]);

    // Before changing the grid, check whether members' saved answers would drop off it.
    if (mode === "edit" && initialValues && gridChanged(initialValues, values)) {
      setLoading(true);
      const preview = await previewHiddenResponses(bandId!, values);
      setLoading(false);
      if (!preview.ok) {
        setErrors([preview.error]);
        return;
      }
      if (preview.data && preview.data.responses > 0) {
        setHidden(preview.data);
        return;
      }
    }
    await save();
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Basics</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="name">Event name</Label>
            <Input
              id="name"
              required
              maxLength={MAX_NAME_LENGTH}
              value={values.name}
              onChange={(e) => update("name", e.target.value)}
              placeholder="The Basement Tapes — Fall Tour"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="description">Description (optional)</Label>
            <Textarea
              id="description"
              maxLength={MAX_DESCRIPTION_LENGTH}
              value={values.description}
              onChange={(e) => update("description", e.target.value)}
              placeholder="A few sentences your members will see"
              rows={3}
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Schedule</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label>Schedule type</Label>
            <Select
              value={values.scheduleType}
              onValueChange={(v) => update("scheduleType", v as ScheduleType)}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SCHEDULE_TYPES.map((t) => (
                  <SelectItem key={t.value} value={t.value}>
                    {t.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="startDate">Start date</Label>
              <Input
                id="startDate"
                type="date"
                required
                value={values.startDate}
                onChange={(e) => update("startDate", e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="endDate">End date</Label>
              <Input
                id="endDate"
                type="date"
                required
                value={values.endDate}
                onChange={(e) => update("endDate", e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label>Days of the week to include</Label>
            <div className="flex flex-wrap gap-1.5">
              {DAYS_OF_WEEK.map((day) => (
                <button
                  key={day.value}
                  type="button"
                  onClick={() => toggleDay(day.value)}
                  className={cn(
                    "rounded-md border px-3 py-1.5 text-xs font-medium transition-colors",
                    values.activeDays.includes(day.value)
                      ? "border-primary bg-primary text-primary-foreground"
                      : "hover:bg-muted"
                  )}
                >
                  {day.short}
                </button>
              ))}
            </div>
          </div>

          {values.scheduleType === "date_time" && (
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-2">
                <Label htmlFor="timeSlotStart">Time window start</Label>
                <Input
                  id="timeSlotStart"
                  type="time"
                  value={values.timeSlotStart}
                  onChange={(e) => update("timeSlotStart", e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="timeSlotEnd">Time window end</Label>
                <Input
                  id="timeSlotEnd"
                  type="time"
                  value={values.timeSlotEnd}
                  onChange={(e) => update("timeSlotEnd", e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="timeSlotMinutes">Slot length (minutes)</Label>
                <Input
                  id="timeSlotMinutes"
                  type="number"
                  min={5}
                  max={480}
                  step={5}
                  value={values.timeSlotMinutes}
                  onChange={(e) => update("timeSlotMinutes", Number(e.target.value))}
                />
              </div>
              {crossesMidnight(values.timeSlotStart, values.timeSlotEnd) && (
                <p className="text-xs text-muted-foreground sm:col-span-3">
                  This window runs past midnight. Times up to {formatTimeSlot(values.timeSlotEnd)} count
                  toward the date the evening starts on.
                </p>
              )}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="eventDurationMinutes">Typical event duration (minutes)</Label>
              <Input
                id="eventDurationMinutes"
                type="number"
                min={0}
                max={1440}
                step={15}
                value={values.eventDurationMinutes}
                onChange={(e) => update("eventDurationMinutes", Number(e.target.value))}
              />
            </div>
            <div className="space-y-2">
              <Label>Timezone</Label>
              <Select value={values.timezone} onValueChange={(v) => update("timezone", v)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TIMEZONES.map((tz) => (
                    <SelectItem key={tz.value} value={tz.value}>
                      {tz.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Location</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label>Location type</Label>
            <Select
              value={values.locationType}
              onValueChange={(v) => update("locationType", v as LocationType)}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {LOCATION_TYPES.map((t) => (
                  <SelectItem key={t.value} value={t.value}>
                    {t.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="location">Location details (optional)</Label>
            <Input
              id="location"
              maxLength={MAX_LOCATION_LENGTH}
              value={values.location}
              onChange={(e) => update("location", e.target.value)}
              placeholder="The Attic, 123 Main St"
            />
          </div>
        </CardContent>
      </Card>

      {errors.length > 0 && (
        <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
          {errors.map((err) => (
            <p key={err}>{err}</p>
          ))}
        </div>
      )}

      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={() => router.back()}>
          Cancel
        </Button>
        <Button type="submit" disabled={loading}>
          {loading ? "Saving…" : mode === "create" ? "Create event" : "Save changes"}
        </Button>
      </div>

      <Dialog
        open={hidden !== null}
        onOpenChange={(next) => {
          if (!next && !loading) setHidden(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Hide some answers?</DialogTitle>
            <DialogDescription>
              {hidden &&
                `This hides ${plural(hidden.responses, "response")} from ${plural(hidden.members, "member")}, because those dates or times won't be on the grid anymore. They come back if you change it back.`}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setHidden(null)} disabled={loading}>
              Keep editing
            </Button>
            <Button type="button" onClick={save} disabled={loading}>
              {loading ? "Saving…" : "Save anyway"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </form>
  );
}

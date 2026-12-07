"use client";

import { useState, type FormEvent } from "react";
import type { CalendarEvent, CalendarEventInput } from "@/lib/store/types";
import { fromMinutes, toMinutes } from "@/lib/calendar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

/** What the dialog is open for: a new appointment with its starting values, or an existing one. */
export type EventDraft =
  | { mode: "create"; day: string; start: string | null; end: string | null }
  | { mode: "edit"; event: CalendarEvent };

export function EventDialog({
  draft,
  onClose,
  onCreate,
  onUpdate,
  onDelete,
}: {
  draft: EventDraft | null;
  onClose: () => void;
  onCreate: (input: CalendarEventInput) => Promise<unknown>;
  onUpdate: (eventId: string, input: CalendarEventInput) => Promise<unknown>;
  onDelete: (eventId: string) => Promise<void>;
}) {
  return (
    <Dialog open={draft !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        {/* Mounted fresh on every open, so the form always starts from the draft. */}
        {draft && (
          <EventForm
            draft={draft}
            onSave={async (input) => {
              if (draft.mode === "create") await onCreate(input);
              else await onUpdate(draft.event.id, input);
              onClose();
            }}
            onDelete={
              draft.mode === "edit"
                ? async () => {
                    await onDelete(draft.event.id);
                    onClose();
                  }
                : undefined
            }
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function EventForm({
  draft,
  onSave,
  onDelete,
}: {
  draft: EventDraft;
  onSave: (input: CalendarEventInput) => Promise<void>;
  onDelete?: () => Promise<void>;
}) {
  const initial = draft.mode === "edit" ? draft.event : { ...draft, title: "", notes: "" };
  const [title, setTitle] = useState(initial.title);
  const [day, setDay] = useState(initial.day);
  const [allDay, setAllDay] = useState(initial.start === null);
  const [start, setStart] = useState(initial.start ?? "09:00");
  const [end, setEnd] = useState(initial.end ?? "10:00");
  const [notes, setNotes] = useState(initial.notes);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /** Moving the start moves the end with it, keeping the length. */
  function changeStart(value: string) {
    if (!value) return;
    const length = Math.max(toMinutes(end) - toMinutes(start), 15);
    setStart(value);
    setEnd(fromMinutes(toMinutes(value) + length));
  }

  async function run(action: () => Promise<void>, failure: string) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      console.error(failure, err);
      setError(`${failure} Check your connection and try again.`);
      setBusy(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmed = title.trim();
    if (trimmed === "") return setError("Enter a title.");
    if (!day) return setError("Pick a date.");
    if (!allDay && toMinutes(end) <= toMinutes(start)) {
      return setError("The end has to be after the start.");
    }
    run(
      () =>
        onSave({
          title: trimmed,
          day,
          start: allDay ? null : start,
          end: allDay ? null : end,
          notes: notes.trim(),
        }),
      "Couldn't save that appointment."
    );
  }

  return (
    <form onSubmit={handleSubmit}>
      <DialogHeader>
        <DialogTitle>{draft.mode === "edit" ? "Edit appointment" : "New appointment"}</DialogTitle>
        <DialogDescription className="sr-only">
          Title, date, time and notes of the appointment.
        </DialogDescription>
      </DialogHeader>
      <div className="flex flex-col gap-4 py-4">
        <div className="flex flex-col gap-2">
          <Label htmlFor="event-title">Title</Label>
          <Input
            id="event-title"
            value={title}
            placeholder="e.g. Dentist"
            onChange={(e) => setTitle(e.target.value)}
            autoFocus
          />
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex flex-col gap-2">
            <Label htmlFor="event-day">Date</Label>
            <Input
              id="event-day"
              type="date"
              value={day}
              onChange={(e) => setDay(e.target.value)}
              className="w-auto"
            />
          </div>
          <label className="flex h-8 items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={allDay}
              onChange={(e) => setAllDay(e.target.checked)}
              className="size-4 accent-primary"
            />
            All day
          </label>
        </div>
        {!allDay && (
          <div className="flex items-end gap-3">
            <div className="flex flex-col gap-2">
              <Label htmlFor="event-start">Start</Label>
              <Input
                id="event-start"
                type="time"
                step={900}
                value={start}
                onChange={(e) => changeStart(e.target.value)}
                className="w-auto"
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="event-end">End</Label>
              <Input
                id="event-end"
                type="time"
                step={900}
                value={end}
                onChange={(e) => e.target.value && setEnd(e.target.value)}
                className="w-auto"
              />
            </div>
          </div>
        )}
        <div className="flex flex-col gap-2">
          <Label htmlFor="event-notes">Notes</Label>
          <Textarea
            id="event-notes"
            value={notes}
            placeholder="Optional"
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
      </div>
      <DialogFooter className="sm:justify-between">
        {onDelete ? (
          <Button
            type="button"
            variant="destructive"
            disabled={busy}
            onClick={() => run(onDelete, "Couldn't delete that appointment.")}
          >
            Delete
          </Button>
        ) : (
          <span />
        )}
        <Button type="submit" disabled={busy}>
          {busy ? "Saving…" : draft.mode === "edit" ? "Save changes" : "Add appointment"}
        </Button>
      </DialogFooter>
    </form>
  );
}

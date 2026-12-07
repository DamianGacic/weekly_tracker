"use client";

import { useEffect, useMemo, useState } from "react";
import type { CalendarEvent, CalendarEventInput } from "@/lib/store/types";
import { useAuth, storeFor } from "@/lib/store/AuthProvider";

/** Loads the Calendar's appointments from the active store. */
export function useCalendarData() {
  const { status, syncVersion } = useAuth();
  const store = useMemo(() => storeFor(status), [status]);

  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (status === "loading") return;
    let active = true;
    store
      .listEvents()
      .then((loaded) => {
        if (!active) return;
        setEvents(loaded);
        setError(null);
        setLoading(false);
      })
      .catch((err) => {
        console.error("Could not load appointments:", err);
        if (!active) return;
        setError("Couldn't load your calendar. Check your connection and reload the page.");
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [store, status, syncVersion]);

  async function createEvent(input: CalendarEventInput) {
    const event = await store.createEvent(input);
    setEvents((prev) => [...prev, event]);
    return event;
  }

  async function updateEvent(eventId: string, input: CalendarEventInput) {
    const updated = await store.updateEvent(eventId, input);
    setEvents((prev) => prev.map((e) => (e.id === eventId ? updated : e)));
    return updated;
  }

  async function deleteEvent(eventId: string) {
    await store.deleteEvent(eventId);
    setEvents((prev) => prev.filter((e) => e.id !== eventId));
  }

  return { events, loading, error, createEvent, updateEvent, deleteEvent };
}

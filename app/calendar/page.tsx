import { AppShell } from "@/components/AppShell";
import { CalendarClient } from "@/components/CalendarClient";

export default function CalendarPage() {
  return (
    <AppShell section="calendar" tab="week" wide>
      <CalendarClient />
    </AppShell>
  );
}

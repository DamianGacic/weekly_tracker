import { NextResponse } from "next/server";

/*
 * Render's free plan puts the app to sleep after 15 minutes without incoming
 * requests, and that can't be changed. To keep it up for about 30 minutes
 * after the last visit instead, every visit (re)starts a timer; if nothing else
 * comes in before it fires, the server requests its own public URL once. That
 * request arrives through Render like any visit, so the 15-minute idle clock
 * starts over and the app sleeps about 30 minutes after the last real visit.
 * The ping itself goes to /api/keepalive, which this proxy skips (see
 * `matcher`), so it doesn't restart the timer and keep the app up forever.
 */
const RENDER_IDLE_MS = 15 * 60_000;
const STAY_UP_MS = 30 * 60_000;
// A little early, so the ping lands before Render's 15 minutes run out.
const PING_AFTER_MS = STAY_UP_MS - RENDER_IDLE_MS - 30_000;

// On globalThis so a reloaded copy of this module still finds the pending timer.
const state = globalThis as typeof globalThis & {
  weeklyKeepAwakeTimer?: ReturnType<typeof setTimeout>;
};

export function proxy() {
  // Set by Render to the service's public URL; unset locally, where there's nothing to keep awake.
  const publicUrl = process.env.RENDER_EXTERNAL_URL;
  if (publicUrl) {
    clearTimeout(state.weeklyKeepAwakeTimer);
    state.weeklyKeepAwakeTimer = setTimeout(() => {
      fetch(new URL("/api/keepalive", publicUrl), { cache: "no-store" }).catch((err) =>
        console.error("Keep-awake ping failed:", err)
      );
    }, PING_AFTER_MS);
  }
  return NextResponse.next();
}

export const config = {
  // Visits only: not build assets, and not the keep-awake ping itself.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|api/keepalive).*)"],
};

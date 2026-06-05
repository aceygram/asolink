"use client";

/**
 * src/hooks/useSessionTimeout.ts
 *
 * Inactivity-based auto-logout hook.
 *
 * What it does:
 *  1. Listens for mouse/keyboard/scroll/touch activity and records a "last active" timestamp.
 *  2. Every 60 seconds (and whenever the user returns to the tab) it checks:
 *       a. Is the Supabase session still alive? If not → silent redirect to /login.
 *       b. Has the user been idle for INACTIVITY_LIMIT_MS? If yes → sign out + toast.
 *  3. Shows a dismissable warning toast 2 minutes before auto-logout fires.
 *
 * Usage — add ONE line to your authenticated layout:
 *   // src/app/dashboard/layout.tsx
 *   "use client";
 *   import { useSessionTimeout } from "@/hooks/useSessionTimeout";
 *   export default function DashboardLayout({ children }) {
 *     useSessionTimeout();
 *     return <>{children}</>;
 *   }
 */

import { useEffect, useRef, useCallback } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { createClient } from "@/lib/supabase";
import { LAST_ACTIVE_KEY } from "@/lib/session";

/** Sign the user out after 1 hour of no activity */
const INACTIVITY_LIMIT_MS = 60 * 60 * 1000;

/** Show a warning this many ms before auto-logout (2 minutes) */
const WARNING_BEFORE_MS = 2 * 60 * 1000;

export function useSessionTimeout() {
  const router = useRouter();

  // The ID of the "you will be logged out" toast, so we can dismiss it if
  // the user becomes active before the timeout fires.
  const warningToastId = useRef<string | undefined>(undefined);

  // Prevents concurrent checks when the interval and the visibility handler
  // both fire at nearly the same time.
  const checkInProgress = useRef(false);

  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  /** Remove our tracking key from localStorage */
  const clearKeys = useCallback(() => {
    localStorage.removeItem(LAST_ACTIVE_KEY);
  }, []);

  /**
   * Signs the user out and redirects to /login.
   *  "inactivity" → shows a toast explaining why.
   *  "expired"    → silent redirect (their JWT was already dead).
   */
  const doSignOut = useCallback(
    async (reason: "inactivity" | "expired") => {
      clearKeys();
      const supabase = createClient();
      await supabase.auth.signOut();

      if (reason === "inactivity") {
        toast.error("You were logged out due to inactivity.");
      }

      router.push("/login");
      router.refresh();
    },
    [router, clearKeys]
  );

  /**
   * Stamps the current time as "last active" and dismisses any pending
   * warning toast — the user came back before the timeout hit.
   */
  const recordActivity = useCallback(() => {
    localStorage.setItem(LAST_ACTIVE_KEY, Date.now().toString());

    if (warningToastId.current) {
      toast.dismiss(warningToastId.current);
      warningToastId.current = undefined;
    }
  }, []);

  /**
   * Core check — runs every 60 s and on tab-focus.
   * Checks session validity first, then idle time.
   */
  const checkSession = useCallback(async () => {
    if (checkInProgress.current) return; // Drop concurrent calls
    checkInProgress.current = true;

    try {
      // ① Verify the Supabase session is still alive
      const supabase = createClient();
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session) {
        await doSignOut("expired");
        return;
      }

      // ② Check how long the user has been idle
      const raw = localStorage.getItem(LAST_ACTIVE_KEY);

      if (!raw) {
        // No timestamp yet (edge case) — seed it and carry on
        recordActivity();
        return;
      }

      const idleMs = Date.now() - parseInt(raw, 10);

      if (idleMs >= INACTIVITY_LIMIT_MS) {
        // Idle limit exceeded → sign out
        await doSignOut("inactivity");
      } else if (
        idleMs >= INACTIVITY_LIMIT_MS - WARNING_BEFORE_MS &&
        !warningToastId.current
      ) {
        // Within the 2-minute warning window → show the toast once
        warningToastId.current = toast(
          "You will be logged out in 2 minutes due to inactivity.",
          { duration: WARNING_BEFORE_MS, icon: "⏱️" }
        );
      }
    } finally {
      checkInProgress.current = false;
    }
  }, [doSignOut, recordActivity]);

  useEffect(() => {
    // Seed the activity clock on first mount
    recordActivity();

    // Passive listeners: update the timestamp on any user interaction.
    // { passive: true } means the browser doesn't wait for us before
    // handling the event — zero performance cost.
    const activityEvents = [
      "mousedown",
      "keydown",
      "scroll",
      "touchstart",
      "pointermove",
    ] as const;

    activityEvents.forEach((evt) =>
      window.addEventListener(evt, recordActivity, { passive: true })
    );

    // Re-run the check the moment the user returns to this tab after
    // being away — catches cases where the idle time crossed the limit
    // while the tab was in the background.
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") checkSession();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);

    // Heartbeat: check every 60 seconds
    intervalRef.current = setInterval(checkSession, 60_000);

    return () => {
      activityEvents.forEach((evt) =>
        window.removeEventListener(evt, recordActivity)
      );
      document.removeEventListener("visibilitychange", onVisibilityChange);
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [recordActivity, checkSession]);
}
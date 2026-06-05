"use client";

/**
 * src/hooks/useSignOut.ts
 *
 * Safe sign-out hook that eliminates the "clicked three times, got three toasts" problem.
 *
 * WHY useRef AND NOT useState FOR THE GUARD:
 *   useState updates are async — by the time the re-render carrying isLoading=true
 *   reaches the DOM, a fast triple-click has already dispatched three calls.
 *   useRef is synchronous: isSigningOutRef.current = true happens immediately in the
 *   same event loop tick, so clicks 2 and 3 are blocked before any await runs.
 *
 * Usage:
 *   const { signOut, isLoading } = useSignOut();
 *
 *   <button onClick={signOut} disabled={isLoading}>
 *     {isLoading ? "Logging out…" : "Log out"}
 *   </button>
 */

import { useRef, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { createClient } from "@/lib/supabase";
import { LAST_ACTIVE_KEY } from "@/lib/session";

export function useSignOut() {
  const router = useRouter();

  // Synchronous in-flight guard — see note above for why this is a ref, not state
  const isSigningOutRef = useRef(false);

  // State drives the disabled/loading UI on the button
  const [isLoading, setIsLoading] = useState(false);

  const signOut = useCallback(async () => {
    // Block any call that arrives while one is already in progress
    if (isSigningOutRef.current) return;
    isSigningOutRef.current = true;
    setIsLoading(true);

    try {
      // Clear the inactivity tracking key before the session ends
      localStorage.removeItem(LAST_ACTIVE_KEY);

      const supabase = createClient();
      const { error } = await supabase.auth.signOut();

      if (error) {
        toast.error("Could not log out. Please try again.");
        return;
      }

      toast.success("Logged out successfully.");
      router.push("/login");
      router.refresh();
    } catch {
      toast.error("Something went wrong. Please try again.");
    } finally {
      // Always reset — lets the user retry if something went wrong
      setIsLoading(false);
      isSigningOutRef.current = false;
    }
  }, [router]);

  return { signOut, isLoading };
}
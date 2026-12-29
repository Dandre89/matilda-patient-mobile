// Insights unread-count, as an app-root Context -- 2026-12-29, Darren's
// live report: "the little red insights counter does not change until
// you log out and log back in."
//
// Root cause, confirmed by reading both call sites: the drawer's badge
// (MatildaDrawer.tsx's CustomDrawerContent) and the Insights screen's own
// header badge (insights-screen.tsx) each kept a COMPLETELY SEPARATE
// `unreadCount` useState, each fetched from GET /api/insights/unread-count
// exactly once on that component's own mount -- never refetched, and
// never told about the other one's changes. insights-screen.tsx's
// markRead() correctly decrements ITS OWN local count the moment a card
// is tapped, but has no way to reach into MatildaDrawer's separate state
// to do the same there. The drawer's CustomDrawerContent effectively
// never remounts for the life of a session (it's the drawer navigator's
// own persistent content), so its one-time fetch just goes stale --
// logging out and back in is the only thing that remounts it and forces
// a fresh fetch, which is exactly the "fixed by relogging" symptom
// Darren described. Same root-cause FAMILY as the clinician console's
// own Sleep Quality NaN% bug earlier tonight: a real field/state
// genuinely out of sync with its source of truth, just a React-state
// version of it rather than a data-type one.
//
// Fixed by making this ONE shared value, following the same
// app-root-Context pattern WatchSyncContext.tsx already established here
// (mounted once in src/app/_layout.tsx, both MatildaDrawer and
// insights-screen read/write the same instance instead of keeping their
// own copies). `refresh()` re-pulls the real backend count (kept as the
// authoritative source, never a local recompute -- insights-screen.tsx's
// own pre-existing comment already documents why: the backend caps the
// list endpoint at 100 rows, so counting off the fetched list silently
// undercounts past that). `decrement()` is for the instant, optimistic
// UI feedback on a single card tap, same as insights-screen.tsx's old
// local behavior, just broadcasting it now instead of keeping it private.
import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiGet } from '../api/client';
import { useAuth } from './AuthContext';

interface InsightsUnreadContextValue {
  unreadCount: number;
  refresh: () => Promise<void>;
  decrement: (by?: number) => void;
}

const InsightsUnreadContext = createContext<InsightsUnreadContextValue | null>(null);

export function InsightsUnreadProvider({ children }: { children: React.ReactNode }) {
  const { isAuthenticated } = useAuth();
  const [unreadCount, setUnreadCount] = useState(0);

  const refresh = useCallback(async () => {
    try {
      const res = await apiGet<{ success: boolean; data: number }>('/api/insights/unread-count');
      setUnreadCount(res?.data ?? 0);
    } catch {
      // best-effort, same fail-soft behavior both old call sites already had
    }
  }, []);

  const decrement = useCallback((by: number = 1) => {
    setUnreadCount((c) => Math.max(0, c - by));
  }, []);

  useEffect(() => {
    if (!isAuthenticated) {
      setUnreadCount(0);
      return;
    }
    refresh();
  }, [isAuthenticated, refresh]);

  return (
    <InsightsUnreadContext.Provider value={{ unreadCount, refresh, decrement }}>
      {children}
    </InsightsUnreadContext.Provider>
  );
}

export function useInsightsUnread(): InsightsUnreadContextValue {
  const ctx = useContext(InsightsUnreadContext);
  if (!ctx) throw new Error('useInsightsUnread must be used inside an InsightsUnreadProvider');
  return ctx;
}

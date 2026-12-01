// Durability for the "finish workout" write. That write flips a session's
// isActive:false via a single fetch (see useFinishWorkoutSession) — if the
// app is backgrounded/killed before it lands, the backend row is stuck
// isActive:true forever and reappears as a live timer on next launch, whose
// only escape hatch (delete) then destroys the already-finished workout.
//
// To make that write survive an interrupted app session, the patch is
// persisted here *before* the network call and only cleared on confirmed
// success. useWorkoutSessions replays any leftover patches against every
// fresh fetch, so a finished workout heals back to isActive:false the
// moment the app is reopened, even if the original write never landed.
import { apiPost } from "@/lib/api";
import type { WorkoutSession } from "@/lib/types";

const STORAGE_KEY = "pleak.pendingWorkoutFinishes";

type FinishPatch = Partial<WorkoutSession> & { id: string };

function readAll(): Record<string, FinishPatch> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, FinishPatch>) : {};
  } catch {
    return {};
  }
}

function writeAll(patches: Record<string, FinishPatch>) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(patches));
  } catch {
    // Best-effort — if storage is unavailable, the finish mutation's own
    // retries are the only durability we get, same as before this existed.
  }
}

export function savePendingFinish(patch: FinishPatch) {
  const all = readAll();
  all[patch.id] = patch;
  writeAll(all);
}

export function clearPendingFinish(id: string) {
  const all = readAll();
  if (id in all) {
    delete all[id];
    writeAll(all);
  }
}

export function getPendingFinishes(): FinishPatch[] {
  return Object.values(readAll());
}

const RETRY_DELAYS_MS = [1000, 3000, 9000];

// Retries a POST a few times with backoff before giving up. Giving up here
// doesn't lose the write — the caller is expected to have already persisted
// it via savePendingFinish, so the next app load (or a later flush) tries
// again.
export async function postWithRetry<T>(
  resource: Parameters<typeof apiPost>[0],
  action: Parameters<typeof apiPost>[1],
  payload: Record<string, unknown>,
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt++) {
    try {
      return await apiPost<T>(resource, action, payload);
    } catch (err) {
      lastError = err;
      const delay = RETRY_DELAYS_MS[attempt];
      if (delay === undefined) break;
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
  throw lastError;
}

// Applies any pending finish patches onto a freshly-fetched session list
// (so a session we already know was finished never renders as active) and
// fires off a background retry for each one so the backend catches up.
export function healAndFlushPendingFinishes(sessions: WorkoutSession[]): WorkoutSession[] {
  const pending = getPendingFinishes();
  if (pending.length === 0) return sessions;

  const byId = new Map(pending.map((p) => [p.id, p]));
  const healed = sessions.map((s) => (byId.has(s.id) ? { ...s, ...byId.get(s.id) } : s));

  for (const patch of pending) {
    postWithRetry("workoutSessions", "update", patch)
      .then(() => clearPendingFinish(patch.id))
      .catch(() => {
        // Left in storage — the next fetch (or app load) will heal + retry again.
      });
  }

  return healed;
}

import { useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { springDefault } from "@/lib/motion";
import {
  Barbell,
  CaretDown,
  CaretLeft,
  CaretRight,
  CaretUp,
  Check,
  CheckCircle,
  Minus,
  Pause,
  Play,
  Plus,
  Trash,
  Trophy,
  X,
} from "@phosphor-icons/react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { EmptyState } from "@/components/ui/EmptyState";
import { Modal } from "@/components/ui/Modal";
import { ExercisePicker } from "@/components/workout/ExercisePicker";
import { useExercises } from "@/lib/queries/exercises";
import {
  useDeleteWorkoutSession,
  useFinishWorkoutSession,
  useUpdateWorkoutSession,
  useWorkoutSessions,
} from "@/lib/queries/workoutSessions";
import { useAuth } from "@/contexts/auth-context";
import { WeightValue } from "@/components/ui/WeightValue";
import { DEFAULT_REPS, REPS_INCREMENT, toWorkoutExercise } from "@/lib/workoutGeneration";
import { formatWeight, fromLb, otherUnit, toLb, weightIncrement } from "@/lib/units";
import { getExercisePR, getLastCompletedSet } from "@/lib/personalRecords";
import { cn } from "@/lib/cn";
import { clearPauseState, loadPauseState, savePauseState } from "@/lib/workoutPause";
import type { WorkoutSummary } from "@/components/workout/WorkoutSummaryModal";
import type { Exercise, WorkoutExercise, WorkoutSession, WorkoutSet } from "@/lib/types";

function formatElapsed(totalSeconds: number) {
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

function firstUnfinishedExerciseIndex(exercises: WorkoutExercise[]) {
  const index = exercises.findIndex((ex) => !ex.finished);
  return index === -1 ? 0 : index;
}

function isSameCalendarDay(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

// Only sets the user actually logged are stored. Older sessions may still
// carry pre-planned or placeholder sets that were never completed; those are
// dropped so they can't be saved back or show up as "incomplete".
function onlyLoggedSets(exercises: WorkoutExercise[]): WorkoutExercise[] {
  return exercises.map((ex) => ({
    ...ex,
    sets: ex.sets.filter((s) => s.completed).map((s, i) => ({ ...s, setNumber: i + 1 })),
  }));
}

// The values the set editor starts with for an exercise. Nothing here is
// saved until the user taps "Complete Set". It carries over the last logged
// set's weight/reps (or distance/duration for cardio), or falls back to any
// leftover planned values from an older session, then to the default reps.
function draftFor(exercise: WorkoutExercise, fallback?: WorkoutSet): WorkoutSet {
  const source = exercise.sets[exercise.sets.length - 1] ?? fallback;
  const isCardio = exercise.exerciseType === "cardio";
  return {
    setNumber: exercise.sets.length + 1,
    completed: false,
    weight: source?.weight,
    reps: source?.reps ?? (isCardio ? undefined : DEFAULT_REPS),
    distance: source?.distance,
    duration: source?.duration,
  };
}

function Stepper({
  value,
  onStep,
  onChange,
  step,
  decimal = false,
}: {
  value: number | undefined;
  onStep: (delta: number) => void;
  onChange: (value: number | undefined) => void;
  step: number;
  decimal?: boolean;
}) {
  const reduceMotion = useReducedMotion();

  return (
    <div className="flex items-center gap-1.5">
      <motion.button
        type="button"
        onClick={() => onStep(-step)}
        whileTap={reduceMotion ? undefined : { scale: 0.97 }}
        transition={springDefault}
        className="flex size-10 shrink-0 items-center justify-center rounded-full bg-surface-card text-ink transition-colors active:bg-surface-strong"
        aria-label="Decrease"
      >
        <Minus size={16} />
      </motion.button>
      <input
        type="number"
        inputMode={decimal ? "decimal" : "numeric"}
        step={decimal ? "any" : undefined}
        value={value ?? ""}
        onChange={(e) => onChange(e.target.value ? Math.max(0, Number(e.target.value)) : undefined)}
        className="h-11 min-w-0 flex-1 tabular rounded-md border border-transparent bg-surface-card text-center text-xl font-semibold text-ink outline-none focus:border-brand-blue focus:ring-4 focus:ring-brand-blue/15"
      />
      <motion.button
        type="button"
        onClick={() => onStep(step)}
        whileTap={reduceMotion ? undefined : { scale: 0.97 }}
        transition={springDefault}
        className="flex size-10 shrink-0 items-center justify-center rounded-full bg-surface-card text-ink transition-colors active:bg-surface-strong"
        aria-label="Increase"
      >
        <Plus size={16} />
      </motion.button>
    </div>
  );
}

function CompletedSetRow({ set, index, isCardio }: { set: WorkoutSet; index: number; isCardio: boolean }) {
  const [isExpanded, setIsExpanded] = useState(false);

  return (
    <div className="border-t border-hairline first:border-t-0">
      <button
        type="button"
        onClick={() => setIsExpanded((v) => !v)}
        className="flex w-full items-center justify-between px-3.5 py-3 text-left"
      >
        <span className="flex items-center gap-2 text-sm text-ink">
          <CheckCircle size={16} weight="fill" className="text-brand-blue" />
          Set {index + 1} completed
        </span>
        {isExpanded ? (
          <CaretUp size={16} className="text-muted" />
        ) : (
          <CaretDown size={16} className="text-muted" />
        )}
      </button>
      {isExpanded && (
        <div className="flex flex-col gap-1 px-3.5 pb-3 text-sm">
          {isCardio ? (
            <>
              {set.distance != null && (
                <div className="flex justify-between">
                  <span className="text-muted">Distance:</span>
                  <span className="text-ink">{set.distance} mi</span>
                </div>
              )}
              {set.duration != null && (
                <div className="flex justify-between">
                  <span className="text-muted">Duration:</span>
                  <span className="text-ink">{set.duration} min</span>
                </div>
              )}
            </>
          ) : (
            <>
              <div className="flex justify-between">
                <span className="text-muted">Weight:</span>
                <WeightValue lb={set.weight ?? 0} className="text-ink" />
              </div>
              <div className="flex justify-between">
                <span className="text-muted">Reps:</span>
                <span className="text-ink">{set.reps ?? 0} reps</span>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

export function ActiveWorkout({
  session,
  userId,
  onFinished,
  onSaveError,
}: {
  session: WorkoutSession;
  userId: string;
  onFinished: (summary: WorkoutSummary) => void;
  onSaveError: (message: string) => void;
}) {
  const { user, weightUnit } = useAuth();
  const { data: library } = useExercises();
  const { data: pastSessions } = useWorkoutSessions(userId);
  const updateSession = useUpdateWorkoutSession(userId);
  const finishSession = useFinishWorkoutSession(userId);
  const deleteSession = useDeleteWorkoutSession(userId);
  const [exercises, setExercises] = useState<WorkoutExercise[]>(() => onlyLoggedSets(session.exercises));
  const [currentIndex, setCurrentIndex] = useState(() => firstUnfinishedExerciseIndex(session.exercises));
  // The in-progress set shown in the editor. It's keyed to an exercise so
  // switching exercises re-seeds it, and it lives outside `exercises` so an
  // unlogged set is never saved.
  const [draftState, setDraftState] = useState<{ exerciseId: string; set: WorkoutSet } | null>(null);
  const [showFinishWorkoutWarning, setShowFinishWorkoutWarning] = useState(false);
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);
  const [showAddExercise, setShowAddExercise] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  // Pause freezes the displayed/saved elapsed time without touching set
  // data. pausedAt is the timestamp pausing began (null while running);
  // totalPausedMs accumulates every past pause so resuming keeps counting
  // from where it left off instead of losing the paused interval. Both are
  // persisted per session so leaving the Workout tab or backgrounding the
  // app doesn't silently un-pause the timer when this remounts.
  const [pausedAt, setPausedAt] = useState<number | null>(() => loadPauseState(session.id).pausedAt);
  const [totalPausedMs, setTotalPausedMs] = useState(() => loadPauseState(session.id).totalPausedMs);
  const isFirstRender = useRef(true);
  const prevLengthRef = useRef(exercises.length);
  const railRef = useRef<HTMLDivElement>(null);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    const initialIndex = firstUnfinishedExerciseIndex(session.exercises);
    setExercises(onlyLoggedSets(session.exercises));
    setCurrentIndex(initialIndex);
    setDraftState(null);
    const pause = loadPauseState(session.id);
    setPausedAt(pause.pausedAt);
    setTotalPausedMs(pause.totalPausedMs);
  }, [session.id]);

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    const timeout = setTimeout(() => {
      updateSession.mutate(
        { id: session.id, exercises },
        { onError: () => onSaveError("Couldn't save your progress — check your connection.") },
      );
    }, 600);
    return () => clearTimeout(timeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exercises]);

  useEffect(() => {
    if (pausedAt) return;
    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, [pausedAt]);

  useEffect(() => {
    if (exercises.length !== prevLengthRef.current) {
      const clamped = Math.max(0, Math.min(currentIndex, exercises.length - 1));
      setCurrentIndex(clamped);
      prevLengthRef.current = exercises.length;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exercises]);

  const pastCompleted = (pastSessions ?? []).filter((s) => s.id !== session.id && !s.isActive);
  const lastTime = (() => {
    const ex = exercises[currentIndex];
    return ex ? getLastCompletedSet(ex.exerciseId, pastCompleted) : null;
  })();
  const current = exercises[currentIndex];
  // The first set of an exercise starts from what was lifted last time,
  // falling back to any planned values left on an older session.
  const draft = current
    ? draftState?.exerciseId === current.exerciseId
      ? draftState.set
      : draftFor(
          current,
          lastTime ??
            session.exercises.find((ex) => ex.exerciseId === current.exerciseId)?.sets.find((s) => !s.completed),
        )
    : undefined;

  // Keep the current exercise in view on the rail, with its neighbours
  // peeking in from either side.
  useEffect(() => {
    const rail = railRef.current;
    const node = rail?.querySelector<HTMLElement>(`[data-rail-index="${currentIndex}"]`);
    if (!rail || !node) return;
    const target = node.offsetLeft - (rail.clientWidth - node.offsetWidth) / 2;
    rail.scrollTo({ left: Math.max(0, target), behavior: reduceMotion ? "auto" : "smooth" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentIndex, exercises.length]);

  const elapsedSeconds = Math.max(
    0,
    Math.round(((pausedAt ?? now) - new Date(session.startTime).getTime() - totalPausedMs) / 1000),
  );
  const exercisesFinished = exercises.filter((ex) => ex.finished).length;
  const bodyweight = user?.weight;
  const isLastExercise = currentIndex === exercises.length - 1;

  function togglePause() {
    const t = Date.now();
    if (pausedAt) {
      const nextTotal = totalPausedMs + (t - pausedAt);
      setTotalPausedMs(nextTotal);
      setPausedAt(null);
      setNow(t);
      savePauseState(session.id, { pausedAt: null, totalPausedMs: nextTotal });
    } else {
      setPausedAt(t);
      setNow(t);
      savePauseState(session.id, { pausedAt: t, totalPausedMs });
    }
  }

  // There's no cap on sets, so any exercise always shows the editor for
  // its next set (seeded from the last logged one).
  function goToExercise(index: number) {
    setCurrentIndex(Math.max(0, Math.min(index, exercises.length - 1)));
  }

  function handleNextExercise() {
    const finishingIndex = currentIndex;
    setExercises((prev) => prev.map((ex, i) => (i !== finishingIndex ? ex : { ...ex, finished: true })));
    if (currentIndex < exercises.length - 1) {
      goToExercise(currentIndex + 1);
    }
  }

  function updateCurrentSet(patch: Partial<WorkoutSet>) {
    if (!current || !draft) return;
    setDraftState({ exerciseId: current.exerciseId, set: { ...draft, ...patch } });
  }

  // Weights are stored in pounds; the stepper works in the preferred unit
  // (2.5 kg or 5 lb plates), stepping from the value as shown so kg
  // entries don't drift.
  function stepCurrentWeight(delta: number) {
    const shown = draft?.weight != null ? fromLb(draft.weight, weightUnit) : 0;
    updateCurrentSet({ weight: toLb(Math.max(0, shown + delta), weightUnit) });
  }

  function stepCurrentReps(delta: number) {
    updateCurrentSet({ reps: Math.max(0, (draft?.reps ?? 0) + delta) });
  }

  function fillBodyweight() {
    if (!bodyweight) return;
    updateCurrentSet({ weight: bodyweight });
  }

  function addExerciseToWorkout(exercise: Exercise) {
    setExercises((prev) => [...prev, toWorkoutExercise(exercise)]);
    setShowAddExercise(false);
  }

  function removeExercise(index: number) {
    setExercises((prev) => prev.filter((_, i) => i !== index));
  }

  // Completing a set never advances to the next exercise or marks it
  // finished — that only happens via "Next Exercise". The logged set is
  // appended and the editor keeps the same values for the next one; no
  // placeholder set is created.
  function completeCurrentSet() {
    if (!current || !draft) return;
    const logged: WorkoutSet = { ...draft, setNumber: current.sets.length + 1, completed: true };
    setExercises((prev) =>
      prev.map((ex, i) => (i !== currentIndex ? ex : { ...ex, sets: [...ex.sets, logged] })),
    );
    setDraftState({ exerciseId: current.exerciseId, set: { ...logged, setNumber: logged.setNumber + 1, completed: false } });
  }

  // Shows the summary card immediately — every value it needs is already
  // known locally — and saves in the background rather than making the
  // user wait on the backend to see their own workout recap.
  function saveAndFinish(exercisesToSave: WorkoutExercise[]) {
    const endTime = new Date();
    // Finishing while paused shouldn't count the current pause as workout time.
    const pausedMs = totalPausedMs + (pausedAt ? endTime.getTime() - pausedAt : 0);
    const totalDurationSec = Math.max(
      0,
      Math.round((endTime.getTime() - new Date(session.startTime).getTime() - pausedMs) / 1000),
    );
    clearPauseState(session.id);
    const durationMins = Math.max(1, Math.round(totalDurationSec / 60));

    onFinished({ name: session.name, durationMins, exercises: exercisesToSave });

    finishSession.mutate(
      {
        id: session.id,
        exercises: exercisesToSave,
        isActive: false,
        endTime: endTime.toISOString(),
        totalDuration: totalDurationSec,
        durationMins,
      },
      { onError: () => onSaveError("Couldn't save this workout — check your connection and try again.") },
    );
  }

  function handleFinishWorkout() {
    const updated = exercises.map((ex, i) => (i === currentIndex ? { ...ex, finished: true } : ex));
    setExercises(updated);
    const unfinishedCount = updated.filter((ex) => !ex.finished).length;
    if (unfinishedCount > 0 && !showFinishWorkoutWarning) {
      setShowFinishWorkoutWarning(true);
      return;
    }
    setShowFinishWorkoutWarning(false);
    saveAndFinish(updated);
  }

  function handleCancelWorkout() {
    clearPauseState(session.id);
    deleteSession.mutate(session.id, {
      onError: () => onSaveError("Couldn't discard the workout — check your connection and try again."),
    });
  }

  // A session that's still isActive but started on an earlier calendar day
  // almost certainly isn't really in progress — it's most likely a "finish"
  // write that never reached the backend (see pendingFinishQueue.ts). The
  // healing pass in useWorkoutSessions already fixes that automatically in
  // the common case; this is the fallback for whatever it doesn't catch, so
  // "discard" is never the only way out of a session that's actually already
  // done.
  function handleMarkAsFinished() {
    finishSession.mutate(
      { id: session.id, isActive: false, endTime: new Date().toISOString() },
      { onError: () => onSaveError("Couldn't save this workout — check your connection and try again.") },
    );
    setShowCancelConfirm(false);
  }

  const isCardio = current?.exerciseType === "cardio";
  const addedIds = new Set(exercises.map((ex) => ex.exerciseId));
  const availableToAdd = (library ?? []).filter((ex) => !addedIds.has(ex.id));

  // Best of this exercise's PR from past sessions and any already-completed
  // sets logged so far this session (which may not have synced back yet).
  const currentPR = current
    ? Math.max(
        getExercisePR(current.exerciseId, (pastSessions ?? []).filter((s) => s.id !== session.id)) ?? -Infinity,
        getExercisePR(current.exerciseId, [{ ...session, exercises }]) ?? -Infinity,
      )
    : -Infinity;
  const hasPR = Number.isFinite(currentPR);
  const isStaleActiveSession = !isSameCalendarDay(new Date(session.startTime), new Date());

  return (
    <div className="mb-8">
      <Card
        variant="outline"
        className="relative mb-4 text-center"
      >
        <motion.button
          type="button"
          onClick={togglePause}
          aria-label={pausedAt ? "Resume workout" : "Pause workout"}
          whileTap={reduceMotion ? undefined : { scale: 0.97 }}
          transition={springDefault}
          className="absolute left-4 top-4 flex size-9 items-center justify-center rounded-full bg-surface-card text-ink transition-colors"
        >
          {pausedAt ? <Play size={18} weight="bold" /> : <Pause size={18} weight="bold" />}
        </motion.button>
        <motion.button
          type="button"
          onClick={() => setShowCancelConfirm(true)}
          aria-label="Cancel workout"
          whileTap={reduceMotion ? undefined : { scale: 0.97 }}
          transition={springDefault}
          className="absolute right-4 top-4 flex size-9 items-center justify-center rounded-full bg-error/10 text-error transition-colors"
        >
          <X size={18} weight="bold" />
        </motion.button>
        <p className="tabular font-display text-[2.75rem] font-semibold leading-none tracking-[-0.03em] text-ink">{formatElapsed(elapsedSeconds)}</p>
        <p className="mt-1.5 text-sm text-muted">
          {pausedAt
            ? "Paused"
            : exercises.length > 0
              ? `Exercise ${currentIndex + 1} of ${exercises.length}`
              : session.name}
        </p>

      </Card>

      {exercises.length === 0 ? (
        <EmptyState
          icon={<Barbell size={22} />}
          title="No exercises logged yet"
          description="Add an exercise to start logging sets."
          action={
            <Button variant="primary" onClick={() => setShowAddExercise(true)}>
              <Plus size={16} weight="bold" />
              Add exercise
            </Button>
          }
        />
      ) : (
        <>
          {/* One connected path from the first exercise to the last. It runs
              edge to edge, so when the workout is longer than the screen the
              next exercise is cut off at the edge, which says there's more. */}
          <div ref={railRef} className="no-scrollbar -mx-4 mb-2 overflow-x-auto px-4 pb-1 md:-mx-6 md:px-6">
            <div className="mx-auto flex w-max items-center">
            {exercises.map((ex, i) => (
              <div key={ex.exerciseId} className="flex items-center">
                {i > 0 && (
                  <span
                    aria-hidden
                    className={cn(
                      "h-0.5 w-4 shrink-0 rounded-pill transition-colors",
                      exercises[i - 1].finished ? "bg-brand-blue" : "bg-surface-strong",
                    )}
                  />
                )}
                <motion.button
                  type="button"
                  data-rail-index={i}
                  onClick={() => goToExercise(i)}
                  aria-label={`Jump to ${ex.name}`}
                  aria-current={i === currentIndex ? "step" : undefined}
                  whileTap={reduceMotion ? undefined : { scale: 0.97 }}
                  transition={springDefault}
                  className={cn(
                    "flex size-9 shrink-0 items-center justify-center rounded-full text-sm font-semibold transition-colors",
                    i === currentIndex
                      ? "bg-brand-blue text-white"
                      : ex.finished
                        ? "bg-brand-blue/15 text-brand-blue"
                        : "bg-canvas text-ink ring-2 ring-inset ring-surface-strong",
                  )}
                >
                  {ex.finished && i !== currentIndex ? <Check size={16} weight="bold" /> : i + 1}
                </motion.button>
              </div>
            ))}
            <span aria-hidden className="h-0.5 w-4 shrink-0 rounded-pill bg-surface-strong" />
            <motion.button
              type="button"
              onClick={() => setShowAddExercise(true)}
              aria-label="Add exercise"
              whileTap={reduceMotion ? undefined : { scale: 0.97 }}
              transition={springDefault}
              className="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-blue/10 text-brand-blue transition-colors active:bg-brand-blue/15"
            >
              <Plus size={16} />
            </motion.button>
            </div>
          </div>
          <p className="mb-4 text-center text-xs text-muted">Tap any exercise to jump to it</p>

          {current && (
            <Card variant="outline" className="mb-4">
              <div className="mb-1 flex items-center justify-between gap-3">
                <p className="text-base font-semibold text-ink">{current.name}</p>
                <motion.button
                  type="button"
                  onClick={() => removeExercise(currentIndex)}
                  aria-label={`Remove ${current.name}`}
                  whileTap={reduceMotion ? undefined : { scale: 0.97 }}
                  transition={springDefault}
                  className="flex size-8 shrink-0 items-center justify-center rounded-full text-muted hover:text-error"
                >
                  <Trash size={16} />
                </motion.button>
              </div>
              <p className="mb-4 text-xs text-muted">{current.finished ? "Finished" : "Current exercise"}</p>

              {draft && (
                <div className="rounded-md bg-surface-soft p-4">
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-ink">Set {current.sets.length + 1}</p>
                    {!isCardio && hasPR && (
                      <span className="flex items-center gap-1 text-xs font-medium text-muted">
                        <Trophy size={14} weight="fill" className="text-brand-gold" />
                        PR: <WeightValue lb={currentPR} />
                      </span>
                    )}
                  </div>

                  {lastTime && !current.sets.some((s) => s.completed) && (
                    <p className="tabular -mt-1.5 mb-3 text-xs text-muted">
                      Filled in from last time:{" "}
                      {isCardio
                        ? [
                            lastTime.distance != null && `${lastTime.distance} mi`,
                            lastTime.duration != null && `${lastTime.duration} min`,
                          ]
                            .filter(Boolean)
                            .join(", ")
                        : `${lastTime.weight != null ? formatWeight(lastTime.weight, weightUnit) : "bodyweight"} × ${lastTime.reps ?? 0}`}
                    </p>
                  )}

                  {isCardio ? (
                    <div className="grid grid-cols-2 gap-4">
                      <label className="flex flex-col gap-1.5">
                        <span className="text-xs text-muted">Distance</span>
                        <Input
                          type="number"
                          inputMode="decimal"
                          value={draft.distance ?? ""}
                          onChange={(e) =>
                            updateCurrentSet({ distance: e.target.value ? Number(e.target.value) : undefined })
                          }
                        />
                      </label>
                      <label className="flex flex-col gap-1.5">
                        <span className="text-xs text-muted">Duration (min)</span>
                        <Input
                          type="number"
                          inputMode="numeric"
                          value={draft.duration ?? ""}
                          onChange={(e) =>
                            updateCurrentSet({ duration: e.target.value ? Number(e.target.value) : undefined })
                          }
                        />
                      </label>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <p className="mb-1.5 flex items-baseline justify-between gap-2 text-xs text-muted">
                          <span>Weight ({weightUnit})</span>
                          {draft.weight != null && (
                            <span className="tabular text-[0.7rem]">
                              {formatWeight(draft.weight, otherUnit(weightUnit))}
                            </span>
                          )}
                        </p>
                        <Stepper
                          value={draft.weight != null ? fromLb(draft.weight, weightUnit) : undefined}
                          onStep={stepCurrentWeight}
                          onChange={(v) => updateCurrentSet({ weight: v == null ? undefined : toLb(v, weightUnit) })}
                          step={weightIncrement(weightUnit)}
                          decimal
                        />
                        {bodyweight != null && (
                          <button
                            type="button"
                            onClick={fillBodyweight}
                            className="mt-2 text-xs font-medium text-brand-blue hover:underline"
                          >
                            BW ({formatWeight(bodyweight, weightUnit)})
                            <span className="ml-1 font-normal text-muted">
                              {formatWeight(bodyweight, otherUnit(weightUnit))}
                            </span>
                          </button>
                        )}
                      </div>
                      <div>
                        <p className="mb-1.5 text-xs text-muted">Reps</p>
                        <Stepper
                          value={draft.reps}
                          onStep={stepCurrentReps}
                          onChange={(v) => updateCurrentSet({ reps: v })}
                          step={REPS_INCREMENT}
                        />
                      </div>
                    </div>
                  )}

                  <Button variant="primary" className="mt-4 w-full" onClick={completeCurrentSet}>
                    <CheckCircle size={16} weight="bold" />
                    Complete Set
                  </Button>
                </div>
              )}

              {current.sets.length > 0 && (
                <div className="mt-3 overflow-hidden rounded-md bg-surface-soft">
                  {current.sets.map((set, i) => (
                    <CompletedSetRow key={i} set={set} index={i} isCardio={isCardio} />
                  ))}
                </div>
              )}
            </Card>
          )}

          <div className="mb-4 flex gap-2">
            <Button
              variant="secondary"
              className="flex-1"
              onClick={() => goToExercise(currentIndex - 1)}
              disabled={currentIndex === 0}
            >
              <CaretLeft size={16} weight="bold" />
              Previous
            </Button>
            {isLastExercise ? (
              <Button variant="primary" className="flex-1" onClick={handleFinishWorkout}>
                <CheckCircle size={16} weight="bold" />
                Finish Workout
              </Button>
            ) : (
              <Button variant="primary" className="flex-1" onClick={handleNextExercise}>
                Next Exercise
                <CaretRight size={16} weight="bold" />
              </Button>
            )}
          </div>
        </>
      )}

      {showAddExercise && (
        <Modal onClose={() => setShowAddExercise(false)} ariaLabel="Add exercise" className="max-w-sm p-5">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-base font-semibold text-ink">Add exercise</h3>
            <button
              type="button"
              onClick={() => setShowAddExercise(false)}
              aria-label="Close"
              className="flex size-8 items-center justify-center rounded-full text-muted hover:text-ink"
            >
              <X size={18} />
            </button>
          </div>
          <ExercisePicker exercises={availableToAdd} onSelect={addExerciseToWorkout} allowCreate autoFocus />
        </Modal>
      )}

      {showFinishWorkoutWarning && (
        <Modal
          onClose={() => setShowFinishWorkoutWarning(false)}
          ariaLabel="Finish workout"
          className="max-w-sm p-6"
        >
          <h3 className="mb-2 text-lg font-semibold text-ink">
            Finish with {exercises.length - exercisesFinished} exercise
            {exercises.length - exercisesFinished === 1 ? "" : "s"} left?
          </h3>
          <p className="mb-3 text-sm text-muted">These haven't been marked done. Sets you've logged are kept either way.</p>
          <ul className="mb-5 overflow-hidden rounded-md bg-surface-soft">
            {exercises.map(
              (ex, i) =>
                !ex.finished && (
                  <li key={ex.exerciseId} className="border-t border-hairline first:border-t-0">
                    <button
                      type="button"
                      onClick={() => {
                        setShowFinishWorkoutWarning(false);
                        goToExercise(i);
                      }}
                      className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left text-sm text-ink transition-colors active:bg-surface-strong"
                    >
                      <span className="min-w-0 truncate">{ex.name}</span>
                      <span className="shrink-0 text-xs text-muted">
                        {ex.sets.filter((s) => s.completed).length} of {ex.sets.length} sets
                      </span>
                    </button>
                  </li>
                ),
            )}
          </ul>
          <div className="flex flex-col gap-2">
            <Button className="w-full" onClick={handleFinishWorkout}>
              Finish workout
            </Button>
            <Button variant="secondary" className="w-full" onClick={() => setShowFinishWorkoutWarning(false)}>
              Keep going
            </Button>
          </div>
        </Modal>
      )}

      {showCancelConfirm && (
        <Modal onClose={() => setShowCancelConfirm(false)} ariaLabel="Cancel workout" className="max-w-sm p-6">
          <h3 className="mb-2 text-lg font-semibold text-ink">
            {isStaleActiveSession ? "Unfinished workout from earlier" : "Cancel this workout?"}
          </h3>
          <p className="mb-5 text-sm text-muted">
            {isStaleActiveSession
              ? "This session started on a previous day and was likely already finished — the save just didn't go through. Mark it as finished to keep it in your history, or discard it."
              : "This discards everything logged in this session and can't be undone."}
          </p>
          <div className="flex flex-col gap-2">
            {isStaleActiveSession && (
              <Button
                variant="primary"
                className="w-full"
                onClick={handleMarkAsFinished}
                disabled={finishSession.isPending}
              >
                {finishSession.isPending ? "Saving…" : "Mark as finished"}
              </Button>
            )}
            <motion.button
              type="button"
              onClick={handleCancelWorkout}
              disabled={deleteSession.isPending}
              whileTap={reduceMotion ? undefined : { scale: 0.97 }}
              transition={springDefault}
              className="flex h-10 w-full items-center justify-center rounded-md bg-error text-sm font-semibold text-white transition-colors disabled:opacity-50"
            >
              {deleteSession.isPending ? "Discarding…" : "Discard workout"}
            </motion.button>
            <Button variant="secondary" className="w-full" onClick={() => setShowCancelConfirm(false)}>
              Keep going
            </Button>
          </div>
        </Modal>
      )}
    </div>
  );
}

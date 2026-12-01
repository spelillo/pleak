import { useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { springDefault } from "@/lib/motion";
import {
  Barbell,
  CaretDown,
  CaretLeft,
  CaretRight,
  CaretUp,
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
import { DEFAULT_REPS, REPS_INCREMENT, WEIGHT_INCREMENT, toWorkoutExercise } from "@/lib/workoutGeneration";
import { getExercisePR } from "@/lib/personalRecords";
import { cn } from "@/lib/cn";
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
}: {
  value: number | undefined;
  onStep: (delta: number) => void;
  onChange: (value: number | undefined) => void;
  step: number;
}) {
  const reduceMotion = useReducedMotion();

  return (
    <div className="flex items-center gap-2">
      <motion.button
        type="button"
        onClick={() => onStep(-step)}
        whileTap={reduceMotion ? undefined : { scale: 0.97 }}
        transition={springDefault}
        className="flex size-10 shrink-0 items-center justify-center rounded-full border border-hairline text-ink transition-colors"
        aria-label="Decrease"
      >
        <Minus size={16} />
      </motion.button>
      <input
        type="number"
        inputMode="numeric"
        value={value ?? ""}
        onChange={(e) => onChange(e.target.value ? Math.max(0, Number(e.target.value)) : undefined)}
        className="h-11 min-w-0 flex-1 rounded-md border border-hairline bg-canvas text-center text-xl font-semibold text-ink outline-none focus:border-brand-blue focus:ring-2 focus:ring-brand-blue/20"
      />
      <motion.button
        type="button"
        onClick={() => onStep(step)}
        whileTap={reduceMotion ? undefined : { scale: 0.97 }}
        transition={springDefault}
        className="flex size-10 shrink-0 items-center justify-center rounded-full border border-hairline text-ink transition-colors"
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
                <span className="text-ink">{set.weight ?? 0} lbs</span>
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
  const { user } = useAuth();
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
  // from where it left off instead of losing the paused interval.
  const [pausedAt, setPausedAt] = useState<number | null>(null);
  const [totalPausedMs, setTotalPausedMs] = useState(0);
  const isFirstRender = useRef(true);
  const prevLengthRef = useRef(exercises.length);

  useEffect(() => {
    const initialIndex = firstUnfinishedExerciseIndex(session.exercises);
    setExercises(onlyLoggedSets(session.exercises));
    setCurrentIndex(initialIndex);
    setDraftState(null);
    setPausedAt(null);
    setTotalPausedMs(0);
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

  const elapsedSeconds = Math.max(
    0,
    Math.round(((pausedAt ?? now) - new Date(session.startTime).getTime() - totalPausedMs) / 1000),
  );
  const exercisesFinished = exercises.filter((ex) => ex.finished).length;
  const bodyweight = user?.weight;
  const isLastExercise = currentIndex === exercises.length - 1;
  const current = exercises[currentIndex];
  const draft = current
    ? draftState?.exerciseId === current.exerciseId
      ? draftState.set
      : draftFor(current, session.exercises.find((ex) => ex.exerciseId === current.exerciseId)?.sets.find((s) => !s.completed))
    : undefined;

  function togglePause() {
    if (pausedAt) {
      setTotalPausedMs((ms) => ms + (Date.now() - pausedAt));
      setPausedAt(null);
    } else {
      setPausedAt(Date.now());
      setNow(Date.now());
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

  function stepCurrentWeight(delta: number) {
    updateCurrentSet({ weight: Math.max(0, (draft?.weight ?? 0) + delta) });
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
    const totalDurationSec = Math.max(
      0,
      Math.round((endTime.getTime() - new Date(session.startTime).getTime() - totalPausedMs) / 1000),
    );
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

  const reduceMotion = useReducedMotion();

  return (
    <div className="mb-8">
      <Card
        variant="outline"
        className="relative mb-4 border-hairline/60 bg-canvas/70 text-center backdrop-blur-md"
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
        <p className="font-display text-2xl font-semibold text-ink">{formatElapsed(elapsedSeconds)}</p>
        <p className="text-sm text-muted">
          {pausedAt
            ? "Paused"
            : exercises.length > 0
              ? `Exercise ${currentIndex + 1} of ${exercises.length}`
              : session.name}
        </p>

        {showFinishWorkoutWarning && (
          <div className="mt-3 flex items-center justify-between gap-3 rounded-md border border-warning/30 bg-warning/10 px-3 py-2 text-left">
            <p className="text-xs text-ink">
              {exercises.length - exercisesFinished} exercise{exercises.length - exercisesFinished === 1 ? "" : "s"}{" "}
              unfinished. Finish anyway?
            </p>
            <div className="flex shrink-0 gap-2">
              <Button size="sm" variant="secondary" onClick={() => setShowFinishWorkoutWarning(false)}>
                Cancel
              </Button>
              <Button size="sm" onClick={handleFinishWorkout}>
                Finish
              </Button>
            </div>
          </div>
        )}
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
          <div className="mb-2 flex items-center justify-center gap-2 overflow-x-auto pb-1">
            {exercises.map((ex, i) => (
              <motion.button
                key={ex.exerciseId}
                type="button"
                onClick={() => goToExercise(i)}
                aria-label={`Jump to ${ex.name}`}
                whileTap={reduceMotion ? undefined : { scale: 0.97 }}
                transition={springDefault}
                className={cn(
                  "flex size-9 shrink-0 items-center justify-center rounded-full text-sm font-semibold transition-colors",
                  i === currentIndex
                    ? "bg-brand-blue text-white"
                    : ex.finished
                      ? "bg-surface-card text-muted"
                      : "border border-hairline text-ink",
                )}
              >
                {ex.finished ? <CheckCircle size={16} weight="fill" /> : i + 1}
              </motion.button>
            ))}
            <motion.button
              type="button"
              onClick={() => setShowAddExercise(true)}
              aria-label="Add exercise"
              whileTap={reduceMotion ? undefined : { scale: 0.97 }}
              transition={springDefault}
              className="flex size-9 shrink-0 items-center justify-center rounded-full border border-dashed border-hairline text-muted transition-colors hover:text-ink"
            >
              <Plus size={16} />
            </motion.button>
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
                <div className="rounded-lg bg-surface-soft p-4">
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-ink">Set {current.sets.length + 1}</p>
                    {!isCardio && hasPR && (
                      <span className="flex items-center gap-1 text-xs font-medium text-muted">
                        <Trophy size={14} weight="fill" className="text-brand-gold" />
                        PR: {currentPR} lb
                      </span>
                    )}
                  </div>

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
                        <p className="mb-1.5 text-xs text-muted">Weight (lbs)</p>
                        <Stepper
                          value={draft.weight}
                          onStep={stepCurrentWeight}
                          onChange={(v) => updateCurrentSet({ weight: v })}
                          step={WEIGHT_INCREMENT}
                        />
                        {bodyweight != null && (
                          <button
                            type="button"
                            onClick={fillBodyweight}
                            className="mt-2 text-xs font-medium text-brand-blue hover:underline"
                          >
                            BW ({bodyweight} lbs)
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
                <div className="mt-3 rounded-lg border border-hairline">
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
          <ExercisePicker exercises={availableToAdd} onSelect={addExerciseToWorkout} />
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

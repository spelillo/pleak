import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { CaretDown, MagnifyingGlass, Plus, X, XCircle } from "@phosphor-icons/react";
import { Badge } from "@/components/ui/Badge";
import { Modal } from "@/components/ui/Modal";
import { CreateExerciseModal } from "@/components/workout/CreateExerciseModal";
import { cn } from "@/lib/cn";
import { categoryLabel } from "@/lib/exerciseLabels";
import { MUSCLE_GROUPS } from "@/lib/muscleGroups";
import { useAuth } from "@/contexts/auth-context";
import { useWorkoutSessions } from "@/lib/queries/workoutSessions";
import { MOVEMENT_TYPES, type MovementType } from "@/lib/workoutGeneration";
import type { Exercise } from "@/lib/types";

interface ExercisePickerModalProps {
  exercises: Exercise[];
  onSelect: (exercise: Exercise) => void;
  onClose: () => void;
  title?: string;
  /** Shows a "Create exercise" row; a newly created exercise is selected. */
  allowCreate?: boolean;
  /** What a new exercise most likely is here, e.g. Push on a push day. */
  createDefaults?: { movementType?: MovementType; muscleGroups?: string[] };
  /** Shown first before anything is narrowed, e.g. alternatives for a swap. */
  suggestions?: Exercise[];
  suggestionsLabel?: string;
}

// Choice overload: before the user narrows things down, show a short list
// (recently used first) instead of the whole library.
const RECENT_LIMIT = 6;
const BROWSE_LIMIT = 15;

type FacetKey = "muscle" | "movement" | "type" | "equipment";
type Filters = Record<FacetKey, string[]>;
const EMPTY_FILTERS: Filters = { muscle: [], movement: [], type: [], equipment: [] };

const FACET_LABELS: Record<FacetKey, string> = {
  muscle: "Muscle",
  movement: "Movement",
  type: "Type",
  equipment: "Equipment",
};

/** Lowercase, punctuation to spaces: "Pull-Up" and "pull up" read the same. */
function normalize(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function searchText(ex: Exercise) {
  return normalize(
    [ex.name, ...ex.muscleGroups, ex.movementType ?? "", categoryLabel(ex.category), ex.equipment ?? ""].join(" "),
  );
}

/**
 * Every word typed must appear somewhere (name, muscles, movement, type,
 * equipment); "pullup" also finds "Pull-Up". Lower rank = better: names
 * that start with the query, then names with a word starting with it,
 * then names containing it, then matches on other fields.
 */
function rankMatch(ex: Exercise, query: string): number | null {
  if (!query) return 3;
  const text = searchText(ex);
  const squashed = text.replace(/ /g, "");
  const tokens = query.split(" ");
  if (!tokens.every((t) => text.includes(t) || squashed.includes(t))) return null;
  const name = normalize(ex.name);
  const squashedName = name.replace(/ /g, "");
  const squashedQuery = query.replace(/ /g, "");
  if (name.startsWith(query) || squashedName.startsWith(squashedQuery)) return 0;
  if (name.split(" ").some((w) => w.startsWith(tokens[0]))) return 1;
  if (name.includes(query) || squashedName.includes(squashedQuery)) return 2;
  return 3;
}

/** Bolds the part of the name that matches what was typed. */
function Highlight({ text, query }: { text: string; query: string }) {
  const first = query.split(" ")[0];
  if (!first) return <>{text}</>;
  const i = text.toLowerCase().indexOf(first);
  if (i < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, i)}
      <mark className="bg-transparent font-semibold text-brand-blue">{text.slice(i, i + first.length)}</mark>
      {text.slice(i + first.length)}
    </>
  );
}

function Chip({
  active,
  onClick,
  children,
  count,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
  count?: number;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-3 py-1.5 text-[0.8125rem] font-medium transition-colors active:opacity-60",
        active ? "bg-brand-blue text-white" : "bg-surface-card text-ink hover:bg-surface-strong",
      )}
    >
      {children}
      {count !== undefined && (
        <span className={cn("tabular text-[11px]", active ? "text-white/75" : "text-muted")}>{count}</span>
      )}
    </button>
  );
}

function SectionLabel({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <p className={cn("px-4 pb-1 pt-3 text-[11px] font-medium uppercase tracking-wide text-muted", className)}>
      {children}
    </p>
  );
}

export function ExercisePickerModal({
  exercises,
  onSelect,
  onClose,
  title,
  allowCreate,
  createDefaults,
  suggestions,
  suggestionsLabel,
}: ExercisePickerModalProps) {
  const { user } = useAuth();
  const { data: sessions } = useWorkoutSessions(user?.id);
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const [customOnly, setCustomOnly] = useState(false);
  const [openFacet, setOpenFacet] = useState<FacetKey | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [showCreate, setShowCreate] = useState(false);

  // Focus the search on wider screens only. On phones the keyboard would
  // cover half the list before the user has decided to type.
  useEffect(() => {
    if (window.matchMedia("(min-width: 768px)").matches) inputRef.current?.focus();
  }, []);

  const normalizedQuery = normalize(query);

  // Options for each facet, in a sensible order, limited to what exists.
  const facetOptions = useMemo(() => {
    const muscles = new Set<string>();
    const types = new Set<string>();
    const equipment = new Set<string>();
    exercises.forEach((ex) => {
      ex.muscleGroups.forEach((m) => muscles.add(m));
      types.add(ex.category);
      if (ex.equipment) equipment.add(ex.equipment);
    });
    const known = MUSCLE_GROUPS.filter((m) => muscles.has(m));
    const extra = [...muscles].filter((m) => !(MUSCLE_GROUPS as readonly string[]).includes(m)).sort();
    return {
      muscle: [...known, ...extra].map((v) => ({ value: v, label: v })),
      movement: MOVEMENT_TYPES.filter((m) => exercises.some((ex) => ex.movementType === m)).map((v) => ({
        value: v,
        label: v,
      })),
      type: [...types].sort().map((v) => ({ value: v, label: categoryLabel(v) })),
      equipment: [...equipment].sort().map((v) => ({ value: v, label: v })),
    } satisfies Record<FacetKey, { value: string; label: string }[]>;
  }, [exercises]);

  const facets = (Object.keys(FACET_LABELS) as FacetKey[]).filter((k) => facetOptions[k].length > 1);
  const hasCustom = exercises.some((ex) => ex.userId);

  function passes(ex: Exercise, skip?: FacetKey) {
    if (customOnly && !ex.userId) return false;
    const f = filters;
    if (skip !== "muscle" && f.muscle.length && !f.muscle.some((m) => ex.muscleGroups.includes(m))) return false;
    if (skip !== "movement" && f.movement.length && !f.movement.includes(ex.movementType ?? "")) return false;
    if (skip !== "type" && f.type.length && !f.type.includes(ex.category)) return false;
    if (skip !== "equipment" && f.equipment.length && !f.equipment.includes(ex.equipment ?? "")) return false;
    return true;
  }

  const ranked = useMemo(() => {
    const out: { ex: Exercise; rank: number }[] = [];
    for (const ex of exercises) {
      const rank = rankMatch(ex, normalizedQuery);
      if (rank !== null) out.push({ ex, rank });
    }
    return out.sort((a, b) => a.rank - b.rank || a.ex.name.localeCompare(b.ex.name));
  }, [exercises, normalizedQuery]);

  const matches = ranked.filter(({ ex }) => passes(ex)).map(({ ex }) => ex);

  // How many results each option would give, given the search and the
  // other facets, so a dead-end filter is visible before it's tapped.
  function optionCount(facet: FacetKey, value: string) {
    return ranked.filter(({ ex }) => {
      if (!passes(ex, facet)) return false;
      switch (facet) {
        case "muscle":
          return ex.muscleGroups.includes(value);
        case "movement":
          return ex.movementType === value;
        case "type":
          return ex.category === value;
        case "equipment":
          return ex.equipment === value;
      }
    }).length;
  }

  function toggle(facet: FacetKey, value: string) {
    setFilters((prev) => {
      const current = prev[facet];
      return {
        ...prev,
        [facet]: current.includes(value) ? current.filter((v) => v !== value) : [...current, value],
      };
    });
  }

  const activeFilterCount =
    filters.muscle.length + filters.movement.length + filters.type.length + filters.equipment.length + (customOnly ? 1 : 0);
  const isNarrowed = !!normalizedQuery || activeFilterCount > 0;

  function clearAll() {
    setFilters(EMPTY_FILTERS);
    setCustomOnly(false);
    setOpenFacet(null);
  }

  // Most recently logged first.
  const recent = useMemo(() => {
    const byId = new Map(exercises.map((ex) => [ex.id, ex]));
    const seen = new Set<string>();
    const out: Exercise[] = [];
    const ordered = [...(sessions ?? [])].sort((a, b) => b.startTime.localeCompare(a.startTime));
    for (const session of ordered) {
      for (const ex of session.exercises) {
        const match = byId.get(ex.exerciseId);
        if (match && !seen.has(match.id)) {
          seen.add(match.id);
          out.push(match);
          if (out.length === RECENT_LIMIT) return out;
        }
      }
    }
    return out;
  }, [sessions, exercises]);

  const topSection = (suggestions?.length ? suggestions.slice(0, 8) : recent).filter((ex) =>
    exercises.some((e) => e.id === ex.id),
  );
  const topLabel = suggestions?.length ? (suggestionsLabel ?? "Suggested") : "Recent";
  const topIds = new Set(topSection.map((ex) => ex.id));
  const browse = isNarrowed ? matches : matches.filter((ex) => !topIds.has(ex.id));
  const visible = isNarrowed || showAll ? browse : browse.slice(0, BROWSE_LIMIT);
  const hiddenCount = browse.length - visible.length;

  // Scrolling the results means the user is browsing, not typing: put the
  // keyboard away so it isn't covering the list.
  function dismissKeyboard() {
    if (document.activeElement === inputRef.current) inputRef.current?.blur();
  }

  const renderRow = (ex: Exercise, i: number) => {
    const detail = [ex.muscleGroups.join(", "), ex.movementType, ex.equipment].filter(Boolean).join(" · ");
    return (
      <li key={ex.id} className={i > 0 ? "border-t border-hairline" : ""}>
        <button
          type="button"
          onClick={() => onSelect(ex)}
          className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-card active:bg-surface-strong"
        >
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="flex items-center gap-1.5">
              <span className="truncate text-sm font-medium text-ink">
                <Highlight text={ex.name} query={normalizedQuery} />
              </span>
              {ex.userId && <Badge tone="purple">Custom</Badge>}
            </span>
            {detail && <span className="truncate text-xs text-muted">{detail}</span>}
          </span>
          {/* Most of the library is weightlifting; tag only the others. */}
          {ex.category !== "weightlifting" && (
            <span className="shrink-0 rounded-full bg-surface-soft px-2 py-0.5 text-[11px] font-medium text-muted">
              {categoryLabel(ex.category)}
            </span>
          )}
        </button>
      </li>
    );
  };

  return (
    <Modal
      onClose={onClose}
      ariaLabel={title ?? "Choose an exercise"}
      className="h-[calc(100svh-2.5rem)] md:h-[min(85vh,44rem)] md:max-w-lg"
    >
      {/* Title row: also the sheet's drag handle on phones. */}
      <div className="flex items-center justify-between gap-3 px-5 pb-2 pt-5">
        <p className="min-w-0 truncate text-base font-semibold text-ink">{title ?? "Choose an exercise"}</p>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="flex size-8 shrink-0 items-center justify-center rounded-full bg-surface-card text-muted hover:text-ink"
        >
          <X size={16} weight="bold" />
        </button>
      </div>

      <div className="border-b border-hairline px-5 pb-3">
        <form
          className="relative"
          onSubmit={(e) => {
            e.preventDefault();
            // Enter picks the best match once the search is specific.
            if (normalizedQuery && matches[0]) onSelect(matches[0]);
            else dismissKeyboard();
          }}
        >
          <MagnifyingGlass
            size={16}
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted"
          />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setShowAll(false);
            }}
            placeholder="Search name, muscle, equipment…"
            enterKeyHint="search"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            className="h-11 w-full appearance-none rounded-md border border-transparent bg-surface-card pl-9 pr-9 text-base text-ink placeholder:text-muted-soft outline-none transition-[border-color,box-shadow] duration-150 focus:border-brand-blue focus:ring-4 focus:ring-brand-blue/15 [&::-webkit-search-cancel-button]:hidden"
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                inputRef.current?.focus();
              }}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 flex size-7 -translate-y-1/2 items-center justify-center text-muted hover:text-ink"
            >
              <XCircle size={18} weight="fill" />
            </button>
          )}
        </form>

        {/* Facets: one row; tapping one opens its options below. */}
        <div className="no-scrollbar -mx-5 mt-3 flex gap-1.5 overflow-x-auto px-5">
          {facets.map((facet) => {
            const selected = filters[facet];
            const label =
              selected.length === 0
                ? FACET_LABELS[facet]
                : selected.length === 1
                  ? (facetOptions[facet].find((o) => o.value === selected[0])?.label ?? selected[0])
                  : `${FACET_LABELS[facet]} · ${selected.length}`;
            const isOpen = openFacet === facet;
            return (
              <button
                key={facet}
                type="button"
                onClick={() => setOpenFacet(isOpen ? null : facet)}
                aria-expanded={isOpen}
                className={cn(
                  "flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-3 py-1.5 text-[0.8125rem] font-medium transition-colors active:opacity-60",
                  selected.length > 0
                    ? "border-brand-blue bg-brand-blue/10 text-brand-blue"
                    : "border-hairline text-ink hover:bg-surface-card",
                  isOpen && selected.length === 0 && "bg-surface-card",
                )}
              >
                {label}
                <CaretDown size={11} weight="bold" className={cn("transition-transform", isOpen && "rotate-180")} />
              </button>
            );
          })}
          {hasCustom && (
            <button
              type="button"
              onClick={() => setCustomOnly((v) => !v)}
              aria-pressed={customOnly}
              className={cn(
                "shrink-0 whitespace-nowrap rounded-full border px-3 py-1.5 text-[0.8125rem] font-medium transition-colors active:opacity-60",
                customOnly
                  ? "border-brand-blue bg-brand-blue/10 text-brand-blue"
                  : "border-hairline text-ink hover:bg-surface-card",
              )}
            >
              My exercises
            </button>
          )}
        </div>

        {openFacet && (
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {facetOptions[openFacet].map((opt) => {
              const active = filters[openFacet].includes(opt.value);
              const count = optionCount(openFacet, opt.value);
              return (
                <span key={opt.value} className={cn(!active && count === 0 && "opacity-40")}>
                  <Chip active={active} onClick={() => toggle(openFacet, opt.value)} count={count}>
                    {opt.label}
                  </Chip>
                </span>
              );
            })}
          </div>
        )}

        {isNarrowed && (
          <div className="mt-2.5 flex items-center justify-between px-0.5 text-xs">
            <span className="text-muted">
              {matches.length} {matches.length === 1 ? "exercise" : "exercises"}
            </span>
            {activeFilterCount > 0 && (
              <button type="button" onClick={clearAll} className="font-medium text-brand-blue active:opacity-60">
                Clear filters
              </button>
            )}
          </div>
        )}
      </div>

      <div
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
        onTouchStart={dismissKeyboard}
        onWheel={dismissKeyboard}
      >
        {allowCreate && (
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="flex w-full items-center gap-2 border-b border-hairline px-4 py-3 text-left text-sm font-semibold text-brand-blue transition-colors hover:bg-surface-card active:bg-surface-strong"
          >
            <Plus size={16} weight="bold" />
            {query.trim() && matches.length === 0 ? `Create “${query.trim()}”` : "Create exercise"}
          </button>
        )}
        {matches.length === 0 ? (
          <div className="px-4 py-10 text-center">
            <p className="text-sm text-muted">No matching exercises.</p>
            {activeFilterCount > 0 && (
              <button
                type="button"
                onClick={clearAll}
                className="mt-2 text-sm font-medium text-brand-blue active:opacity-60"
              >
                Clear filters
              </button>
            )}
          </div>
        ) : (
          <>
            {!isNarrowed && topSection.length > 0 && (
              <>
                <SectionLabel>{topLabel}</SectionLabel>
                <ul>{topSection.map(renderRow)}</ul>
                <SectionLabel className="border-t border-hairline">All exercises</SectionLabel>
              </>
            )}
            <ul>{visible.map(renderRow)}</ul>
            {hiddenCount > 0 && (
              <button
                type="button"
                onClick={() => setShowAll(true)}
                className="w-full border-t border-hairline px-4 py-3 text-left text-sm font-medium text-brand-blue transition-colors active:bg-surface-strong"
              >
                Show all {browse.length} exercises
              </button>
            )}
            <div className="h-4" />
          </>
        )}
      </div>

      {showCreate && (
        <CreateExerciseModal
          initialName={matches.length === 0 ? query.trim() : ""}
          initialMuscleGroups={filters.muscle.length ? filters.muscle : createDefaults?.muscleGroups}
          initialMovementType={(filters.movement[0] as MovementType | undefined) ?? createDefaults?.movementType}
          onCreated={(ex) => {
            setShowCreate(false);
            onSelect(ex);
          }}
          onClose={() => setShowCreate(false)}
        />
      )}
    </Modal>
  );
}

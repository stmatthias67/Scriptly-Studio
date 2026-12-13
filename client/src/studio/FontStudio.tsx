import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  Check,
  ChevronLeft,
  CircleHelp,
  Copy,
  Eraser,
  Eye,
  Feather,
  FilePenLine,
  Minus,
  PenLine,
  Plus,
  Redo2,
  Trash2,
  Undo2,
} from "lucide-react";
import { useLocation } from "wouter";
import { toast } from "sonner";
import type { FontProject, Glyph, Point, Stroke } from "./types";
import {
  FONT_BASELINE,
  getFontFamily,
  inkedVariants,
  loadFont,
  variantForOccurrence,
} from "./font-engine";
import { Modal, NumberField } from "./components";
import { eraseStrokes } from "./stroke-tools";
import { planLimits } from "./plan";
import { HandwritingSample, InkLetter, InkStroke } from "./HandwritingSample";
import { fontHasEdits, newFontProject, useStudio } from "./store";
import {
  fontCharacterGroups,
  fontTexts as t,
  type FontGroupId,
} from "./locales/fonts";
import "./FontStudio.css";

const MAX_VARIANTS = 3;
/** Width of the drawing area at 100 % view size, in CSS pixels. */
const CANVAS_BASE_WIDTH = 440;
const VIEW_SCALE_MIN = 50;
const VIEW_SCALE_MAX = 160;
const VIEW_SCALE_KEY = "scriptly-font-view-scale";

function readViewScale(): number {
  try {
    const stored = Number(localStorage.getItem(VIEW_SCALE_KEY));
    if (stored >= VIEW_SCALE_MIN && stored <= VIEW_SCALE_MAX) return stored;
  } catch {
    // ignore unavailable storage
  }
  return 100;
}
const DRAWING_SIZE = 400;

type Tool = "pen" | "eraser";
type StrokeHistory = Stroke[][];

function cloneStrokes(strokes: Stroke[]): Stroke[] {
  return strokes.map(stroke => ({
    width: stroke.width,
    points: stroke.points.map(point => ({ ...point })),
  }));
}

function containsInk(strokes: Stroke[] | undefined) {
  return Boolean(strokes?.some(stroke => stroke.points.length > 0));
}

function getVariants(glyph: Glyph | undefined) {
  return glyph?.variants?.length ? glyph.variants : [[]];
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

/** One visible character that can be drawn (no spaces or control characters). */
function isDrawableCharacter(character: string): boolean {
  const code = character.codePointAt(0) ?? 0;
  return Array.from(character).length === 1 && code > 32 && !/\s/.test(character) && !(code >= 0x7f && code < 0xa0);
}

const STANDARD_CHARACTERS = new Set<string>(
  fontCharacterGroups.flatMap(item => [...item.characters])
);

/** Characters of a font that are not in any standard group, in code point order. */
function extraFontCharacters(project: FontProject, added: string[] = []): string[] {
  const keys = Object.keys(project.glyphs ?? {}).filter(
    character => isDrawableCharacter(character) && project.glyphs[character]?.variants.some(containsInk)
  );
  return Array.from(new Set([...keys, ...added]))
    .filter(character => !STANDARD_CHARACTERS.has(character))
    .sort((a, b) => (a.codePointAt(0) ?? 0) - (b.codePointAt(0) ?? 0));
}

function projectCharacterCount(project: FontProject) {
  return Object.values(project.glyphs).filter(glyph =>
    glyph.variants.some(containsInk)
  ).length;
}

function currentVariantStrokes(
  project: FontProject,
  character: string,
  variantIndex: number
) {
  const variants = getVariants(project.glyphs[character]);
  return variants[variantIndex] ?? variants[0] ?? [];
}

function missingPreviewCharacters(
  project: FontProject,
  text: string,
  variantIndex: number
) {
  return [
    ...new Set(
      [...text].filter(
        character =>
          !/\s/.test(character) &&
          !containsInk(currentVariantStrokes(project, character, variantIndex))
      )
    ),
  ];
}

function formatDate(timestamp: number) {
  return new Intl.DateTimeFormat("de-DE", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(timestamp);
}

/** Pen width range in drawing units; 8 matches a fineliner in documents. */
/**
 * "Dicke" uses the values of GoodNotes pens (millimetres on the page, 0.05
 * steps). Strokes are stored in drawing units (400 per em), so the value is
 * converted at the reference writing size: the default document font size of
 * 28 px (one em = 7.41 mm), at which text fills a standard 6 mm ruled line.
 * A letter written with "0,35" then looks like GoodNotes handwriting with a
 * 0.35 mm pen; at other font sizes the pen scales with the letters.
 */
const REFERENCE_FONT_PX = 28;
const PEN_UNITS_PER_MM = 400 / ((REFERENCE_FONT_PX * 25.4) / 96);
const DICKE_MIN = 0.1;
const DICKE_MAX = 1.5;
const DICKE_STEP = 0.05;
const DICKE_DEFAULT = 0.35;
const DICKE_KEY = "scriptly-font-dicke";
const toUnits = (dicke: number) => dicke * PEN_UNITS_PER_MM;
const toDicke = (units: number) =>
  Math.round((units / PEN_UNITS_PER_MM) / DICKE_STEP) * DICKE_STEP;

function readDicke(): number {
  try {
    const stored = Number(localStorage.getItem(DICKE_KEY));
    if (Number.isFinite(stored) && stored >= DICKE_MIN && stored <= DICKE_MAX)
      return stored;
  } catch {
    // Storage may be unavailable; the default is used.
  }
  return DICKE_DEFAULT;
}

/** Characters requested via ?zeichen=… and the page to return to (?zurueck=…). */
function readCharacterRequest(): { characters: string[]; back: string | null } {
  if (typeof window === "undefined") return { characters: [], back: null };
  const params = new URLSearchParams(window.location.search);
  const characters = Array.from(
    new Set(
      Array.from(params.get("zeichen") ?? "").filter(character => {
        const code = character.codePointAt(0) ?? 0;
        return code > 32 && !/\s/.test(character) && !(code >= 0x7f && code < 0xa0);
      })
    )
  ).slice(0, 80);
  const back = params.get("zurueck");
  return {
    characters,
    back: back && /^\/(?!\/)[^\s]*$/.test(back) ? back : null,
  };
}

/** The four writing lines of a school notebook, derived from the font baseline. */
function guideLines(baseline: number) {
  const base = clamp(baseline, 200, 360);
  const top = Math.max(24, base - 255);
  const mean = base - (base - top) * 0.52;
  const bottom = Math.min(DRAWING_SIZE - 12, base + (base - top) * 0.36);
  return { top, mean, base, bottom };
}

function writingHint(character: string) {
  if (/\p{Lu}|\d/u.test(character)) return t.hintCapital;
  if (/[bdfhkltß]/.test(character)) return t.hintAscender;
  if (/[gjpqy]/.test(character)) return t.hintDescender;
  if (/\p{Ll}/u.test(character)) return t.hintLower;
  return t.hintMark;
}

function FontWorkspace({
  initialProject,
  isDraft = false,
}: {
  initialProject: FontProject;
  isDraft?: boolean;
}) {
  const { updateFont, settings } = useStudio();
  const savedRef = useRef(!isDraft);
  const [, navigate] = useLocation();
  const projectRef = useRef<FontProject>(initialProject);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const activePointer = useRef<number | null>(null);
  const [request] = useState(readCharacterRequest);
  const baseGroups: ReadonlyArray<{
    id: string;
    label: string;
    characters: readonly string[];
  }> = request.characters.length
    ? [
        { id: "missing", label: t.missingGroup, characters: request.characters },
        ...fontCharacterGroups,
      ]
    : fontCharacterGroups;
  const firstCharacter = request.characters[0] ?? "A";
  const strokesRef = useRef<Stroke[]>(
    cloneStrokes(currentVariantStrokes(initialProject, firstCharacter, 0))
  );
  const [project, setProject] = useState(initialProject);
  const [groupId, setGroupId] = useState<FontGroupId | "missing" | "extra">(
    request.characters.length ? "missing" : "upper"
  );
  const [activeCharacter, setActiveCharacter] = useState(firstCharacter);
  const [activeVariant, setActiveVariant] = useState(0);
  const [strokes, setStrokes] = useState<Stroke[]>(() =>
    cloneStrokes(strokesRef.current)
  );
  const [undoStack, setUndoStack] = useState<StrokeHistory>([]);
  const [redoStack, setRedoStack] = useState<StrokeHistory>([]);
  const [tool, setTool] = useState<Tool>("pen");
  const [dicke, setDicke] = useState<number>(readDicke);
  const penWidth = toUnits(dicke);
  useEffect(() => {
    try {
      localStorage.setItem(DICKE_KEY, String(dicke));
    } catch {
      // A convenience only.
    }
  }, [dicke]);
  const [showGuides, setShowGuides] = useState(true);
  // Display size only: drawing happens in fixed 400-unit coordinates, so this
  // never changes the stored strokes, pen width or the font in documents.
  const [viewScale, setViewScale] = useState(readViewScale);
  useEffect(() => {
    try {
      localStorage.setItem(VIEW_SCALE_KEY, String(viewScale));
    } catch {
      // Storage may be unavailable (private mode); the setting is a convenience.
    }
  }, [viewScale]);
  const [eraserAt, setEraserAt] = useState<Point | null>(null);
  const templateRef = useRef<SVGTextElement | null>(null);
  const [templateBox, setTemplateBox] = useState<{
    left: number;
    right: number;
  } | null>(null);
  const [clearOpen, setClearOpen] = useState(false);
  const [previewText, setPreviewText] = useState<string>(t.previewDefault);
  const [previewFamilies, setPreviewFamilies] = useState<string[]>(() =>
    Array.from({ length: MAX_VARIANTS }, (_, index) =>
      getFontFamily(initialProject.id, index)
    )
  );
  const [fontName, setFontName] = useState(initialProject.name);
  const [addedCharacters, setAddedCharacters] = useState<string[]>([]);
  const [newCharacter, setNewCharacter] = useState("");

  // The width guides follow the template letter, so they show how wide this
  // particular character should be (an "m" is wider than an "i").
  useLayoutEffect(() => {
    let live = true;
    const measure = () => {
      const box = templateRef.current?.getBBox();
      if (!live) return;
      if (!box || !box.width) {
        setTemplateBox(null);
        return;
      }
      const pad = 4;
      setTemplateBox({
        left: Math.max(2, box.x - pad),
        right: Math.min(DRAWING_SIZE - 2, box.x + box.width + pad),
      });
    };
    measure();
    void document.fonts?.ready.then(measure);
    return () => {
      live = false;
    };
  }, [activeCharacter, showGuides]);

  const replaceStrokes = useCallback((next: Stroke[]) => {
    const copy = cloneStrokes(next);
    strokesRef.current = copy;
    setStrokes(copy);
  }, []);

  const commitProject = useCallback(
    (transform: (current: FontProject) => FontProject) => {
      const next = transform(projectRef.current);
      projectRef.current = next;
      setProject(next);
      if (!savedRef.current) {
        if (!fontHasEdits(next)) return next;
        savedRef.current = true;
        // Keep the editor mounted; only the address changes so a reload reopens this font.
        window.history.replaceState(
          window.history.state,
          "",
          `/schriften/${next.id}`
        );
      }
      updateFont(next);
      return next;
    },
    [updateFont]
  );

  const persistStrokes = useCallback(
    (
      nextStrokes: Stroke[],
      character = activeCharacter,
      variant = activeVariant
    ) => {
      return commitProject(current => {
        const glyphs = { ...current.glyphs };
        const variants = getVariants(glyphs[character]).map(cloneStrokes);
        while (variants.length <= variant) variants.push([]);
        variants[variant] = cloneStrokes(nextStrokes);
        if (variants.some(containsInk)) glyphs[character] = { variants };
        else delete glyphs[character];
        return { ...current, glyphs, updatedAt: Date.now() };
      });
    },
    [activeCharacter, activeVariant, commitProject]
  );

  const loadCharacter = useCallback(
    (character: string, variant: number) => {
      const stored = currentVariantStrokes(
        projectRef.current,
        character,
        variant
      );
      replaceStrokes(stored);
      setUndoStack([]);
      setRedoStack([]);
    },
    [replaceStrokes]
  );

  useEffect(() => {
    const variants = getVariants(projectRef.current.glyphs[activeCharacter]);
    const safeVariant = Math.min(activeVariant, variants.length - 1);
    if (safeVariant !== activeVariant) {
      setActiveVariant(safeVariant);
      return;
    }
    loadCharacter(activeCharacter, safeVariant);
  }, [activeCharacter, activeVariant, loadCharacter]);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      void Promise.all(
        Array.from({ length: MAX_VARIANTS }, (_, index) =>
          loadFont(project, index)
        )
      )
        .then(families => {
          if (active) setPreviewFamilies(families);
        })
        .catch(() => {
          if (active)
            setPreviewFamilies(
              Array.from({ length: MAX_VARIANTS }, (_, index) =>
                getFontFamily(project.id, index)
              )
            );
        });
    }, 180);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [project, activeVariant]);

  const currentVariants = getVariants(project.glyphs[activeCharacter]);
  // Characters outside the standard groups (added for a document or by hand)
  // get their own group, so they can always be opened and changed again.
  const extraCharacters = extraFontCharacters(project, addedCharacters);
  const groups: ReadonlyArray<{
    id: string;
    label: string;
    characters: readonly string[];
  }> = [...baseGroups, { id: "extra", label: t.extraGroup, characters: extraCharacters }];
  const group = groups.find(item => item.id === groupId) ?? groups[0];
  const allCharacters = [
    ...fontCharacterGroups.flatMap(item => item.characters),
    ...extraCharacters,
  ];
  const finished = allCharacters.filter(character =>
    project.glyphs[character]?.variants.some(containsInk)
  ).length;
  const overallProgress = allCharacters.length
    ? Math.round((finished / allCharacters.length) * 100)
    : 0;
  const selectedStatus = containsInk(
    currentVariantStrokes(project, activeCharacter, activeVariant)
  )
    ? t.statusComplete
    : containsInk(strokes)
      ? t.statusInProgress
      : t.statusNotStarted;
  const previewMissing = useMemo(
    () => missingPreviewCharacters(project, previewText, activeVariant),
    [project, previewText, activeVariant]
  );

  function rememberCurrent() {
    const snapshot = cloneStrokes(strokesRef.current);
    setUndoStack(history => [...history.slice(-59), snapshot]);
    setRedoStack([]);
  }

  function localPoint(sample: {
    clientX: number;
    clientY: number;
    pressure: number;
    pointerType?: string;
  }): Point | undefined {
    const bounds = svgRef.current?.getBoundingClientRect();
    if (!bounds || !bounds.width || !bounds.height) return undefined;
    return {
      x: clamp(
        ((sample.clientX - bounds.left) / bounds.width) * DRAWING_SIZE,
        0,
        DRAWING_SIZE
      ),
      y: clamp(
        ((sample.clientY - bounds.top) / bounds.height) * DRAWING_SIZE,
        0,
        DRAWING_SIZE
      ),
      // Only a pen reports real pressure; mice and fingers send fixed values.
      pressure:
        sample.pointerType === "pen" && sample.pressure > 0
          ? sample.pressure
          : undefined,
    };
  }

  // Pen and touch drags must never scroll the page under the canvas, otherwise
  // the stroke lands where the page was before it moved.
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg || svg.dataset.touchGuard) return;
    svg.dataset.touchGuard = "true";
    const block = (event: TouchEvent) => event.preventDefault();
    svg.addEventListener("touchstart", block, { passive: false });
    svg.addEventListener("touchmove", block, { passive: false });
  });

  const eraserRadius = Math.max(6, penWidth * 1.2);
  const guides = guideLines(FONT_BASELINE);

  function eraseAt(point: Point) {
    const next = eraseStrokes(strokesRef.current, point, eraserRadius);
    if (next === strokesRef.current) return;
    replaceStrokes(next);
  }

  function beginDrawing(event: ReactPointerEvent<SVGSVGElement>) {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    const point = localPoint(event);
    if (!point) return;
    event.preventDefault();
    rememberCurrent();
    activePointer.current = event.pointerId;
    event.currentTarget.setPointerCapture(event.pointerId);
    if (tool === "eraser") {
      eraseAt(point);
      return;
    }
    replaceStrokes([
      ...strokesRef.current,
      { width: penWidth, points: [point] },
    ]);
  }

  function moveDrawing(event: ReactPointerEvent<SVGSVGElement>) {
    if (tool === "eraser") {
      const hover = localPoint(event);
      setEraserAt(hover ?? null);
    }
    if (activePointer.current !== event.pointerId) return;
    event.preventDefault();
    // Pens report many samples per frame; use all of them so fast strokes keep
    // their shape instead of being drawn as straight segments.
    const native = event.nativeEvent;
    const coalesced =
      typeof native.getCoalescedEvents === "function"
        ? native.getCoalescedEvents()
        : [];
    const samples = coalesced.length ? coalesced : [native];
    const points = samples
      .map(sample => localPoint(sample))
      .filter((point): point is Point => Boolean(point));
    if (!points.length) return;
    if (tool === "eraser") {
      points.forEach(eraseAt);
      return;
    }
    const next = cloneStrokes(strokesRef.current);
    const activeStroke = next[next.length - 1];
    if (!activeStroke) return;
    let changed = false;
    for (const point of points) {
      const previous = activeStroke.points[activeStroke.points.length - 1];
      if (
        previous &&
        Math.hypot(previous.x - point.x, previous.y - point.y) < 0.5
      )
        continue;
      activeStroke.points.push(point);
      changed = true;
    }
    if (changed) replaceStrokes(next);
  }

  function endDrawing(event: ReactPointerEvent<SVGSVGElement>) {
    if (activePointer.current !== event.pointerId) return;
    activePointer.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId);
    persistStrokes(strokesRef.current);
  }

  function switchCharacter(character: string) {
    if (character === activeCharacter) return;
    persistStrokes(strokesRef.current);
    setActiveCharacter(character);
    setActiveVariant(0);
  }

  function undo() {
    if (!undoStack.length) {
      toast.message(t.noUndo);
      return;
    }
    const next = cloneStrokes(undoStack[undoStack.length - 1]);
    const currentSnapshot = cloneStrokes(strokesRef.current);
    setUndoStack(history => history.slice(0, -1));
    setRedoStack(history => [...history, currentSnapshot]);
    replaceStrokes(next);
    persistStrokes(next);
  }

  function redo() {
    if (!redoStack.length) {
      toast.message(t.noRedo);
      return;
    }
    const next = cloneStrokes(redoStack[redoStack.length - 1]);
    const currentSnapshot = cloneStrokes(strokesRef.current);
    setRedoStack(history => history.slice(0, -1));
    setUndoStack(history => [...history, currentSnapshot]);
    replaceStrokes(next);
    persistStrokes(next);
  }

  function saveCharacter() {
    persistStrokes(strokesRef.current);
    toast.success(t.characterSaved);
  }

  function clearCharacter() {
    rememberCurrent();
    replaceStrokes([]);
    persistStrokes([]);
    setClearOpen(false);
    toast.success(t.clearSaved);
  }

  function addVariant() {
    if (currentVariants.length >= MAX_VARIANTS) {
      toast.message(t.variantLimit);
      return;
    }
    if (currentVariants.length >= planLimits(settings.plan).variants) {
      toast.error(t.variantPlanLimit, {
        action: { label: t.limitUpgrade, onClick: () => navigate("/abo") },
      });
      return;
    }
    persistStrokes(strokesRef.current);
    const nextIndex = currentVariants.length;
    commitProject(current => {
      const glyphs = { ...current.glyphs };
      const variants = getVariants(glyphs[activeCharacter]).map(cloneStrokes);
      variants.push([]);
      glyphs[activeCharacter] = { variants };
      return { ...current, glyphs, updatedAt: Date.now() };
    });
    setActiveVariant(nextIndex);
  }

  function removeVariant() {
    if (currentVariants.length <= 1) {
      toast.message(t.firstVariant);
      return;
    }
    persistStrokes(strokesRef.current);
    const nextIndex = Math.max(0, activeVariant - 1);
    commitProject(current => {
      const glyphs = { ...current.glyphs };
      const variants = getVariants(glyphs[activeCharacter]).map(cloneStrokes);
      variants.splice(activeVariant, 1);
      if (variants.some(containsInk)) glyphs[activeCharacter] = { variants };
      else delete glyphs[activeCharacter];
      return { ...current, glyphs, updatedAt: Date.now() };
    });
    setActiveVariant(nextIndex);
  }

  function saveName() {
    const nextName = fontName.trim().slice(0, 80);
    if (!nextName) {
      setFontName(project.name);
      toast.error(t.nameRequired);
      return;
    }
    if (nextName !== project.name) {
      commitProject(current => ({
        ...current,
        name: nextName,
        updatedAt: Date.now(),
      }));
      toast.success(t.renamed);
    }
  }

  return (
    <main className="font-studio page-shell">
      <header className="font-studio-header">
        <button
          className="font-back"
          type="button"
          onClick={() => navigate("/schriften")}
        >
          <ChevronLeft size={17} />
          {t.backToFonts}
        </button>
        <div className="font-title-wrap">
          <p className="eyebrow">{t.studioEyebrow}</p>
          <h1>{t.studioTitle}</h1>
          <p>{t.studioDescription}</p>
        </div>
        <div className="font-header-actions">
          <label className="font-name-field">
            <span>{t.nameLabel}</span>
            <input
              value={fontName}
              maxLength={80}
              onChange={event => {
                const value = event.target.value;
                setFontName(value);
                if (value.trim())
                  commitProject(current => ({
                    ...current,
                    name: value.slice(0, 80),
                    updatedAt: Date.now(),
                  }));
              }}
              onBlur={saveName}
              aria-label={t.nameLabel}
            />
          </label>
        </div>
      </header>

      {request.back && (
        <section className="font-missing-banner card" role="status">
          <div>
            <strong>{t.missingBanner}</strong>
            <span className="font-missing-list">
              {request.characters.map(character => (
                <button
                  key={character}
                  type="button"
                  className={
                    containsInk(currentVariantStrokes(project, character, 0))
                      ? "done"
                      : ""
                  }
                  onClick={() => {
                    setGroupId("missing");
                    switchCharacter(character);
                  }}
                >
                  {character}
                </button>
              ))}
            </span>
            <small>
              {(() => {
                const open = request.characters.filter(
                  character =>
                    !containsInk(currentVariantStrokes(project, character, 0))
                ).length;
                return open ? `${open} ${t.missingOpen}` : t.missingDone;
              })()}
            </small>
          </div>
          <button
            className="btn primary"
            type="button"
            onClick={() => {
              persistStrokes(strokesRef.current);
              navigate(request.back as string);
            }}
          >
            <ChevronLeft size={16} />
            {t.backToDocument}
          </button>
        </section>
      )}

      <section className="font-overview card" aria-label={t.progress}>
        <div className="font-progress-label">
          <span>{t.progress}</span>
          <strong>
            {finished} / {allCharacters.length} {t.completed}
          </strong>
        </div>
        <div className="font-progress-track" aria-hidden="true">
          <span style={{ width: `${overallProgress}%` }} />
        </div>
        <span className="font-progress-number">{overallProgress}%</span>
      </section>

      <div className="font-studio-layout">
        <aside className="font-characters card">
          <div className="font-side-heading">
            <div>
              <p className="eyebrow">{t.characterGroups}</p>
              <h2>{group.label}</h2>
            </div>
            <FilePenLine size={19} />
          </div>
          <div
            className="font-group-tabs"
            role="tablist"
            aria-label={t.characterGroups}
          >
            {groups.map(item => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={groupId === item.id}
                className={groupId === item.id ? "active" : ""}
                onClick={() => {
                  setGroupId(item.id as FontGroupId | "missing" | "extra");
                  if (item.characters.length) switchCharacter(item.characters[0]);
                }}
              >
                {item.label}
                <span>
                  {
                    item.characters.filter(character =>
                      containsInk(currentVariantStrokes(project, character, 0))
                    ).length
                  }
                  /{item.characters.length}
                </span>
              </button>
            ))}
          </div>
          <div className="character-grid" aria-label={group.label}>
            {group.characters.map(character => {
              const drawn = containsInk(
                currentVariantStrokes(project, character, 0)
              );
              const inProgress =
                character === activeCharacter && containsInk(strokes) && !drawn;
              const label = inProgress
                ? t.statusInProgress
                : drawn
                  ? t.statusComplete
                  : t.statusNotStarted;
              return (
                <button
                  key={character}
                  type="button"
                  className={`character-cell ${character === activeCharacter ? "selected" : ""} ${drawn ? "complete" : ""} ${inProgress ? "in-progress" : ""}`}
                  onClick={() => switchCharacter(character)}
                  aria-label={`${character}: ${label}`}
                >
                  <span>{character}</span>
                  {drawn && <Check size={12} aria-hidden="true" />}
                </button>
              );
            })}
          </div>
          {group.id === "extra" && (
            <form
              className="font-add-character"
              onSubmit={event => {
                event.preventDefault();
                const character = Array.from(newCharacter.trim())[0];
                if (!character || !isDrawableCharacter(character)) {
                  toast.error(t.addCharacterInvalid);
                  return;
                }
                setNewCharacter("");
                if (!extraCharacters.includes(character) && !fontCharacterGroups.some(item => (item.characters as readonly string[]).includes(character)))
                  setAddedCharacters(current => [...current, character]);
                switchCharacter(character);
              }}
            >
              {!extraCharacters.length && <p>{t.extraEmpty}</p>}
              <label>
                <span>{t.addCharacter}</span>
                <input
                  value={newCharacter}
                  onChange={event => setNewCharacter(event.target.value)}
                  placeholder={t.addCharacterPlaceholder}
                  aria-label={t.addCharacter}
                  maxLength={4}
                />
              </label>
              <button type="submit" className="btn secondary small">
                {t.addCharacterButton}
              </button>
            </form>
          )}
        </aside>

        <section
          className="font-drawing-card card"
          aria-label={`${t.drawingArea} ${activeCharacter}`}
        >
          <div className="font-drawing-heading">
            <div>
              <p className="eyebrow">{t.selectedCharacter}</p>
              <h2>
                <span>{activeCharacter}</span>
                <small>{selectedStatus}</small>
              </h2>
            </div>
            <div className="font-variant-controls" aria-label={t.variants}>
              {currentVariants.map((_, index) => (
                <button
                  key={index}
                  type="button"
                  className={index === activeVariant ? "active" : ""}
                  onClick={() => {
                    persistStrokes(strokesRef.current);
                    setActiveVariant(index);
                  }}
                  aria-label={`${t.variant} ${index + 1}`}
                >
                  {index + 1}
                </button>
              ))}
              <button
                className="icon-btn"
                type="button"
                onClick={addVariant}
                aria-label={t.addVariant}
              >
                <Plus size={15} />
              </button>
              <button
                className="icon-btn"
                type="button"
                onClick={removeVariant}
                aria-label={t.removeVariant}
              >
                <Minus size={15} />
              </button>
            </div>
          </div>

          <label className="font-view-size">
            <span>{t.viewSize}</span>
            <input
              type="range"
              min={VIEW_SCALE_MIN}
              max={VIEW_SCALE_MAX}
              step={5}
              value={viewScale}
              aria-label={t.viewSize}
              onChange={event => setViewScale(Number(event.target.value))}
            />
            <output>{viewScale}%</output>
          </label>
          <p className="font-view-size-hint">{t.viewSizeHint}</p>

          <div
            className="font-canvas-wrap"
            style={{ maxWidth: (CANVAS_BASE_WIDTH * viewScale) / 100 }}
          >
            <svg
              ref={svgRef}
              className={`font-canvas ${tool === "eraser" ? "erasing" : ""}`}
              viewBox={`0 0 ${DRAWING_SIZE} ${DRAWING_SIZE}`}
              role="img"
              aria-label={`${t.drawingArea} ${activeCharacter}`}
              onPointerDown={beginDrawing}
              onPointerMove={moveDrawing}
              onPointerUp={endDrawing}
              onPointerCancel={endDrawing}
              onPointerLeave={() => setEraserAt(null)}
            >
              {showGuides && (
                <g className="font-guides" aria-hidden="true">
                  <rect
                    className="font-guide-band"
                    x="0"
                    width={DRAWING_SIZE}
                    y={guides.mean}
                    height={guides.base - guides.mean}
                  />
                  <text
                    ref={templateRef}
                    className="font-template"
                    x={DRAWING_SIZE / 2}
                    y={guides.base}
                    fontSize={(guides.base - guides.top) / 0.68}
                    textAnchor="middle"
                  >
                    {activeCharacter}
                  </text>
                  {templateBox && (
                    <g className="font-guide font-guide-width">
                      {[templateBox.left, templateBox.right].map((x, index) => (
                        <line
                          key={index}
                          x1={x}
                          x2={x}
                          y1={guides.top - 12}
                          y2={guides.bottom}
                        />
                      ))}
                      <text
                        x={(templateBox.left + templateBox.right) / 2}
                        y={guides.bottom + 10}
                        textAnchor="middle"
                      >
                        {t.guideWidth}
                      </text>
                    </g>
                  )}
                  {(
                    [
                      ["top", guides.top, t.guideTop],
                      ["mean", guides.mean, t.guideMean],
                      ["base", guides.base, t.guideBase],
                      ["bottom", guides.bottom, t.guideBottom],
                    ] as const
                  ).map(([key, y, label]) => (
                    <g key={key} className={`font-guide font-guide-${key}`}>
                      <line x1="0" x2={DRAWING_SIZE} y1={y} y2={y} />
                      <text x="8" y={y - 5}>
                        {label}
                      </text>
                    </g>
                  ))}
                </g>
              )}
              {strokes.map((stroke, index) => (
                <InkStroke key={index} stroke={stroke} />
              ))}
              {tool === "eraser" && eraserAt && (
                <circle
                  className="font-eraser-ring"
                  cx={eraserAt.x}
                  cy={eraserAt.y}
                  r={eraserRadius}
                />
              )}
            </svg>
            {!containsInk(strokes) && (
              <p className="font-empty-drawing">
                <PenLine size={18} />
                {t.emptyDrawing}
              </p>
            )}
          </div>

          <div className="font-tool-row">
            <div
              className="font-tool-toggle"
              role="group"
              aria-label={t.penWidth}
            >
              <button
                type="button"
                className={tool === "pen" ? "active" : ""}
                onClick={() => setTool("pen")}
              >
                <PenLine size={16} />
                {t.pen}
              </button>
              <button
                type="button"
                className={tool === "eraser" ? "active" : ""}
                onClick={() => setTool("eraser")}
              >
                <Eraser size={16} />
                {t.eraser}
              </button>
            </div>
            <label className="font-width-slider">
              <span>{t.penWidth}</span>
              <i
                aria-hidden="true"
                style={{
                  width: Math.min(44, Math.max(2, penWidth * (viewScale / 100) * 1.1)),
                  height: Math.min(44, Math.max(2, penWidth * (viewScale / 100) * 1.1)),
                }}
              />
              <input
                type="range"
                min={DICKE_MIN}
                max={DICKE_MAX}
                step={DICKE_STEP}
                value={dicke}
                aria-label={t.penWidth}
                onChange={event => setDicke(Number(event.target.value))}
              />
              <NumberField
                value={dicke}
                min={DICKE_MIN}
                max={DICKE_MAX}
                decimals={2}
                aria-label={t.penWidth}
                onChange={value =>
                  setDicke(
                    Math.min(DICKE_MAX, Math.max(DICKE_MIN, toDicke(toUnits(value))))
                  )
                }
              />
            </label>
            <div className="font-tool-actions">
              <button
                className="icon-btn"
                type="button"
                onClick={undo}
                aria-label={t.undo}
              >
                <Undo2 size={17} />
              </button>
              <button
                className="icon-btn"
                type="button"
                onClick={redo}
                aria-label={t.redo}
              >
                <Redo2 size={17} />
              </button>
              <button
                className={`icon-btn ${showGuides ? "active" : ""}`}
                type="button"
                onClick={() => setShowGuides(value => !value)}
                aria-label={showGuides ? t.hideGuides : t.showGuides}
              >
                <Eye size={17} />
              </button>
              <button
                className="icon-btn danger"
                type="button"
                onClick={() => setClearOpen(true)}
                aria-label={t.clear}
              >
                <Trash2 size={17} />
              </button>
            </div>
            <button
              className="btn primary small"
              type="button"
              onClick={saveCharacter}
            >
              <Check size={15} />
              {t.saveCharacter}
            </button>
          </div>
          <p className="font-inline-hint">
            {tool === "eraser" ? <Eraser size={14} /> : <PenLine size={14} />}
            {tool === "eraser" ? t.eraserHint : writingHint(activeCharacter)}
          </p>
          <p className="font-variant-note">
            <CircleHelp size={14} />
            {t.variantDescription}
          </p>
        </section>
      </div>

      <section className="font-preview card">
        <div className="font-preview-heading">
          <div>
            <p className="eyebrow">{t.preview}</p>
            <h2>{t.preview}</h2>
          </div>
          <span className="tag">
            <Feather size={14} />
            {t.selectedVariant} {activeVariant + 1}
          </span>
        </div>
        <label className="font-preview-input">
          <span>{t.previewText}</span>
          <textarea
            aria-label={t.previewText}
            value={previewText}
            rows={3}
            onChange={event => setPreviewText(event.target.value.slice(0, 700))}
          />
        </label>
        <p
          className="font-preview-text"
          style={{ "--font-view-scale": viewScale / 100 } as CSSProperties}
        >
          {(() => {
            const seen = new Map<string, number>();
            return [...previewText].map((character, index) => {
              const occurrence = seen.get(character) ?? 0;
              seen.set(character, occurrence + 1);
              const variant = variantForOccurrence(
                project,
                character,
                occurrence,
                activeVariant
              );
              if (character !== " " && inkedVariants(project.glyphs?.[character]).length)
                return (
                  <InkLetter
                    key={`${index}-${character}`}
                    project={project}
                    character={character}
                    variant={variant}
                  />
                );
              const family = previewFamilies[variant] ?? previewFamilies[0];
              return (
                <span
                  className="font-preview-letter"
                  key={`${index}-${character}`}
                  style={{ fontFamily: `"${family}", Caveat, cursive` }}
                >
                  {character}
                </span>
              );
            });
          })()}
        </p>
        <div
          className={`font-missing ${previewMissing.length ? "warning" : "ok"}`}
        >
          {previewMissing.length ? (
            <>
              <CircleHelp size={16} />
              <div>
                <strong>
                  {t.missingCharacters}: {previewMissing.join(" ")}
                </strong>
                <span>{t.previewFallback}</span>
              </div>
            </>
          ) : (
            <>
              <Check size={16} />
              <span>{t.noMissingCharacters}</span>
            </>
          )}
        </div>
      </section>

      <Modal
        open={clearOpen}
        onClose={() => setClearOpen(false)}
        title={t.clearTitle}
      >
        <p className="font-modal-copy">{t.clearDescription}</p>
        <div className="font-modal-actions">
          <button
            className="btn secondary"
            type="button"
            onClick={() => setClearOpen(false)}
          >
            {t.cancel}
          </button>
          <button
            className="btn primary"
            type="button"
            onClick={clearCharacter}
          >
            {t.confirmClear}
          </button>
        </div>
      </Modal>
    </main>
  );
}

export default function FontStudio({ projectId }: { projectId?: string }) {
  const { data, settings } = useStudio();
  const [, navigate] = useLocation();
  // A new font starts as an unsaved draft: nothing is stored until the first edit.
  const [draft] = useState(() => newFontProject());
  const project = projectId
    ? data.fonts.find(font => font.id === projectId)
    : undefined;

  if (!projectId && data.fonts.length >= planLimits(settings.plan).fonts)
    return (
      <main className="font-route-state page-shell">
        <p className="eyebrow">{t.studioEyebrow}</p>
        <h1>{t.limitTitle}</h1>
        <p>{t.limitDescription}</p>
        <div className="font-route-actions">
          <button
            className="btn primary"
            type="button"
            onClick={() => navigate("/abo")}
          >
            {t.limitUpgrade}
          </button>
          <button
            className="btn secondary"
            type="button"
            onClick={() => navigate("/schriften")}
          >
            {t.backToFonts}
          </button>
        </div>
      </main>
    );
  if (!projectId)
    return <FontWorkspace key={draft.id} initialProject={draft} isDraft />;
  if (!project)
    return (
      <main className="font-route-state page-shell">
        <p className="eyebrow">{t.studioEyebrow}</p>
        <h1>{t.missingProjectTitle}</h1>
        <p>{t.missingProjectDescription}</p>
        <button
          className="btn primary"
          type="button"
          onClick={() => navigate("/schriften")}
        >
          {t.backToFonts}
        </button>
      </main>
    );
  return <FontWorkspace key={project.id} initialProject={project} />;
}

export function FontsPage() {
  const { data, settings, updateFont, deleteFont } = useStudio();
  const [, navigate] = useLocation();
  const [renaming, setRenaming] = useState<FontProject | null>(null);
  const [deleting, setDeleting] = useState<FontProject | null>(null);
  const [name, setName] = useState("");

  function create() {
    navigate("/schrift-erstellen");
  }

  function duplicate(font: FontProject) {
    if (data.fonts.length >= planLimits(settings.plan).fonts) {
      toast.error(t.limitDescription, {
        action: { label: t.limitUpgrade, onClick: () => navigate("/abo") },
      });
      return;
    }
    const duplicateId =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `${font.id}-${Date.now()}`;
    const copy: FontProject = {
      ...structuredClone(font),
      id: duplicateId,
      name: `${font.name} – Kopie`.slice(0, 80),
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    updateFont(copy);
    toast.success(t.duplicated);
    navigate(`/schriften/${copy.id}`);
  }

  function startRename(font: FontProject) {
    setRenaming(font);
    setName(font.name);
  }

  function saveRename() {
    if (!renaming) return;
    const nextName = name.trim().slice(0, 80);
    if (!nextName) {
      toast.error(t.nameRequired);
      return;
    }
    updateFont({ ...renaming, name: nextName, updatedAt: Date.now() });
    setRenaming(null);
    toast.success(t.renamed);
  }

  function confirmDelete() {
    if (!deleting) return;
    deleteFont(deleting.id);
    setDeleting(null);
    toast.success(t.deleted);
  }

  return (
    <main className="fonts-page page-shell">
      <header className="fonts-page-heading">
        <div>
          <p className="eyebrow">{t.galleryEyebrow}</p>
          <h1>{t.galleryTitle}</h1>
          <p>{t.galleryDescription}</p>
        </div>
        <button className="btn primary" type="button" onClick={create}>
          <Plus size={17} />
          {t.create}
        </button>
      </header>
      {!data.fonts.length ? (
        <section className="font-gallery-empty empty-state">
          <div className="empty-icon">
            <Feather size={25} />
          </div>
          <h2>{t.emptyTitle}</h2>
          <p>{t.emptyDescription}</p>
          <button className="btn primary" type="button" onClick={create}>
            <Plus size={16} />
            {t.createFirst}
          </button>
        </section>
      ) : (
        <section className="font-gallery" aria-label={t.galleryTitle}>
          {data.fonts.map(font => (
            <article className="font-gallery-card card" key={font.id}>
              <div className="font-gallery-paper">
                <HandwritingSample
                  project={font}
                  emptyLabel={t.noCharactersYet}
                />
                <span>
                  {projectCharacterCount(font)} {t.completed}
                </span>
              </div>
              <div className="font-gallery-info">
                <div>
                  <h2>{font.name}</h2>
                  <p>{formatDate(font.updatedAt)}</p>
                </div>
                <div className="font-card-actions">
                  <button
                    className="icon-btn"
                    type="button"
                    onClick={() => navigate(`/schriften/${font.id}`)}
                    aria-label={t.editAria}
                  >
                    <FilePenLine size={16} />
                  </button>
                  <button
                    className="icon-btn"
                    type="button"
                    onClick={() => startRename(font)}
                    aria-label={t.rename}
                  >
                    <PenLine size={16} />
                  </button>
                  <button
                    className="icon-btn"
                    type="button"
                    onClick={() => duplicate(font)}
                    aria-label={t.duplicateAria}
                  >
                    <Copy size={16} />
                  </button>
                  <button
                    className="icon-btn danger"
                    type="button"
                    onClick={() => setDeleting(font)}
                    aria-label={t.deleteAria}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
              <button
                className="btn secondary small font-open-button"
                type="button"
                onClick={() => navigate(`/schriften/${font.id}`)}
              >
                {t.open}
              </button>
            </article>
          ))}
        </section>
      )}

      <Modal
        open={Boolean(renaming)}
        onClose={() => setRenaming(null)}
        title={t.rename}
      >
        <label className="font-modal-field">
          <span>{t.nameLabel}</span>
          <input
            autoFocus
            value={name}
            maxLength={80}
            onChange={event => setName(event.target.value)}
            onKeyDown={event => {
              if (event.key === "Enter") saveRename();
            }}
          />
          <small>{t.nameHint}</small>
        </label>
        <div className="font-modal-actions">
          <button
            className="btn secondary"
            type="button"
            onClick={() => setRenaming(null)}
          >
            {t.cancel}
          </button>
          <button className="btn primary" type="button" onClick={saveRename}>
            {t.saved}
          </button>
        </div>
      </Modal>
      <Modal
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        title={t.removeTitle}
      >
        <p className="font-modal-copy">{t.removeDescription}</p>
        <div className="font-modal-actions">
          <button
            className="btn secondary"
            type="button"
            onClick={() => setDeleting(null)}
          >
            {t.cancel}
          </button>
          <button className="btn primary" type="button" onClick={confirmDelete}>
            {t.confirmRemove}
          </button>
        </div>
      </Modal>
    </main>
  );
}

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type WheelEvent,
} from "react";
import { Link, useLocation } from "wouter";
import {
  AlertTriangle,
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowLeft,
  FileImage,
  FilePlus2,
  Maximize,
  PanelRight,
  PenLine,
  Plus,
  Redo2,
  RefreshCw,
  Type,
  Undo2,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { toast } from "sonner";
import { EmptyState, NumberField } from "./components";
import ExportDialog from "./ExportDialog";
import PaperPreview from "./PaperPreview";
import { PaperControls } from "./PaperControls";
import { planLimits } from "./plan";
import { useStudio } from "./store";
import {
  paperDimensions,
  type DocumentSource,
  type StudioDocument,
} from "./types";
import { loadFontVariants } from "./font-engine";
import {
  buildFailureMessage,
  buildPages,
  documentSource,
  MAX_SOURCE_LENGTH,
  type BuildResult,
} from "./document-builder";
import {
  fontSource,
  invalidateTextLayouts,
  layoutTextElement,
  missingCharacters,
  type MissingCharacter,
} from "./text-render";
import MissingGlyphsDialog, { addCharactersHref } from "./MissingGlyphsDialog";
import { CopyPromptCard, SfStatus } from "./SfAssist";
import { editorText as t, editorDefaults } from "./locales/editor";
import "./Editor.css";

const clone = <T,>(value: T): T => structuredClone(value);
const limitHistory = <T,>(history: T[]) => history.slice(-60);

/** Zoom of the paper view relative to the width that fits the workspace. */
const ZOOM_MIN = 0.5;
const ZOOM_MAX = 4;
const ZOOM_STEP = 1.25;
const clampZoom = (value: number) =>
  Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(value * 100) / 100));
/** Waiting time after typing before the document is rebuilt. */
const REBUILD_DELAY = 350;

function isTextInput(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    Boolean(target.closest('input, textarea, select, [contenteditable="true"]'))
  );
}

/** Text of every page joined; used to tell whether a rebuild changed anything. */
const pagesSignature = (document: StudioDocument) =>
  document.pages
    .map(page => page.elements.map(element => `${element.id}:${element.text}:${element.fontSize}:${element.color}:${element.align}`).join("|"))
    .join("§");

export default function Editor({ documentId }: { documentId: string }) {
  const { data, settings, updateDocument, createDocument } = useStudio();
  const [, navigate] = useLocation();
  const document = data.documents.find(item => item.id === documentId);
  const [currentPageIndex, setCurrentPageIndex] = useState(0);
  const [showAllPages, setShowAllPages] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [missingForExport, setMissingForExport] = useState<MissingCharacter[]>([]);
  const [undoHistory, setUndoHistory] = useState<StudioDocument[]>([]);
  const [redoHistory, setRedoHistory] = useState<StudioDocument[]>([]);
  const [titleDraft, setTitleDraft] = useState(document?.title ?? "");
  const [fontsReady, setFontsReady] = useState(0);
  const [buildError, setBuildError] = useState("");
  const buildErrorRef = useRef("");
  buildErrorRef.current = buildError;
  const [zoom, setZoom] = useState(1);
  const [fitWidth, setFitWidth] = useState(760);
  const canvasAreaRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const zoomAnchor = useRef<{ fx: number; fy: number; cx: number; cy: number } | null>(null);
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  /** Changes on every pinch step, so the view also follows two-finger panning. */
  const [pinchStep, setPinchStep] = useState(0);
  const documentRef = useRef(document);
  documentRef.current = document;
  /** State before a text field was focused; only recorded once something changes. */
  const pendingSnapshot = useRef<StudioDocument | null>(null);
  const rebuildTimer = useRef<number | undefined>(undefined);

  const source: DocumentSource | undefined = useMemo(
    () =>
      document
        ? documentSource(document, settings.defaultFontId || data.fonts[0]?.id || "")
        : undefined,
    [document, settings.defaultFontId, data.fonts]
  );
  const [contentDraft, setContentDraft] = useState(source?.text ?? "");
  const contentFocused = useRef(false);

  useEffect(() => {
    let active = true;
    void loadFontVariants(data.fonts)
      .then(() => window.document.fonts?.load('400 28px "Caveat"'))
      .catch(() => {})
      .then(() => {
        if (!active) return;
        invalidateTextLayouts();
        setFontsReady(value => value + 1);
      });
    return () => {
      active = false;
    };
  }, [data.fonts]);

  const currentPage =
    document?.pages[
      Math.min(currentPageIndex, Math.max(0, (document?.pages.length ?? 1) - 1))
    ];

  useEffect(() => {
    if (!document) return;
    setCurrentPageIndex(index => Math.min(index, document.pages.length - 1));
    setTitleDraft(document.title);
  }, [document?.id, document?.pages.length, document?.title]);

  // Undo, redo and other tabs change the source; follow unless the user is typing.
  useEffect(() => {
    if (!contentFocused.current && source) setContentDraft(source.text);
  }, [source?.text]);

  const writeDocument = useCallback(
    (next: StudioDocument) => {
      const saved = { ...next, updatedAt: Date.now() };
      documentRef.current = saved;
      updateDocument(saved);
    },
    [updateDocument]
  );

  const saveSnapshot = useCallback(() => {
    const current = documentRef.current;
    if (!current) return;
    setUndoHistory(history => limitHistory([...history, clone(current)]));
    setRedoHistory([]);
  }, []);

  const pageLimit = planLimits(settings.plan).pages;

  /**
   * Rebuilds all pages from a changed source. If the result cannot be built
   * (too many pages), the source is still saved so nothing typed is lost,
   * and the pages stay as they were until the problem is solved.
   */
  const rebuild = useCallback(
    (patch: Partial<DocumentSource>, record = true): BuildResult | null => {
      const current = documentRef.current;
      if (!current) return null;
      const base = documentSource(current, settings.defaultFontId || data.fonts[0]?.id || "");
      const nextSource: DocumentSource = { ...base, ...patch, paper: clone(patch.paper ?? base.paper) };
      const font = data.fonts.find(item => item.id === nextSource.fontId);
      if (font) nextSource.fontStamp = font.updatedAt;
      // Nothing changed (e.g. a field committing the value it already has).
      if (
        record &&
        current.source &&
        !buildErrorRef.current &&
        JSON.stringify({ ...current.source, fontStamp: 0 }) ===
          JSON.stringify({ ...nextSource, fontStamp: 0 })
      )
        return null;
      const result = buildPages(nextSource, data.fonts, pageLimit, current.pages);
      if (record) saveSnapshot();
      const next = clone(current);
      next.source = nextSource;
      if (result.ok) {
        next.pages = result.pages;
        setBuildError("");
      } else {
        setBuildError(buildFailureMessage(result, pageLimit));
      }
      writeDocument(next);
      return result;
    },
    [data.fonts, pageLimit, saveSnapshot, settings.defaultFontId, writeDocument]
  );

  // When the handwriting changed (e.g. missing characters were added), the
  // document is rebuilt once so it uses the new letters.
  useEffect(() => {
    const current = documentRef.current;
    if (!fontsReady || !current?.source) return;
    const font = data.fonts.find(item => item.id === current.source?.fontId);
    if (!font || current.source.fontStamp === font.updatedAt) return;
    const before = pagesSignature(current);
    const result = buildPages({ ...current.source, fontStamp: font.updatedAt }, data.fonts, pageLimit, current.pages);
    if (!result.ok) {
      setBuildError(buildFailureMessage(result, pageLimit));
      return;
    }
    const next = clone(current);
    next.source = { ...current.source, fontStamp: font.updatedAt };
    next.pages = result.pages;
    if (pagesSignature(next) !== before || current.source.fontStamp !== font.updatedAt) writeDocument(next);
  }, [fontsReady, data.fonts, pageLimit, writeDocument]);

  const scheduleContentRebuild = (text: string) => {
    window.clearTimeout(rebuildTimer.current);
    rebuildTimer.current = window.setTimeout(() => {
      const snapshot = pendingSnapshot.current;
      pendingSnapshot.current = null;
      if (snapshot) {
        setUndoHistory(history => limitHistory([...history, snapshot]));
        setRedoHistory([]);
      }
      rebuild({ text }, false);
    }, REBUILD_DELAY);
  };

  useEffect(() => () => window.clearTimeout(rebuildTimer.current), []);

  const applyContentNow = () => {
    window.clearTimeout(rebuildTimer.current);
    const snapshot = pendingSnapshot.current;
    pendingSnapshot.current = null;
    if (snapshot) {
      setUndoHistory(history => limitHistory([...history, snapshot]));
      setRedoHistory([]);
      rebuild({ text: contentDraft }, false);
    } else rebuild({ text: contentDraft });
  };

  const undo = useCallback(() => {
    const current = documentRef.current;
    if (!current || !undoHistory.length) {
      toast.message(t.noUndo);
      return;
    }
    window.clearTimeout(rebuildTimer.current);
    const snapshot = undoHistory[undoHistory.length - 1];
    setUndoHistory(history => history.slice(0, -1));
    setRedoHistory(history => limitHistory([...history, clone(current)]));
    writeDocument(snapshot);
    setContentDraft(documentSource(snapshot).text);
  }, [undoHistory, writeDocument]);

  const redo = useCallback(() => {
    const current = documentRef.current;
    if (!current || !redoHistory.length) {
      toast.message(t.noRedo);
      return;
    }
    window.clearTimeout(rebuildTimer.current);
    const snapshot = redoHistory[redoHistory.length - 1];
    setRedoHistory(history => history.slice(0, -1));
    setUndoHistory(history => limitHistory([...history, clone(current)]));
    writeDocument(snapshot);
    setContentDraft(documentSource(snapshot).text);
  }, [redoHistory, writeDocument]);

  /** A new page is a page break at the end of the content. */
  const addPage = () => {
    if ((documentRef.current?.pages.length ?? 0) >= pageLimit) {
      toast.error(t.pageLimit.replace("{count}", String(pageLimit)), {
        action: { label: t.plans, onClick: () => navigate("/abo") },
      });
      return;
    }
    const text = `${contentDraft.replace(/\s+$/, "")}\n[[SF:PAGEBREAK/]]`;
    setContentDraft(text);
    const result = rebuild({ text });
    if (result?.ok) {
      setCurrentPageIndex(result.pages.length - 1);
      toast.success(t.pageAdded);
    }
  };

  const saveTitle = () => {
    if (!document || !titleDraft.trim() || titleDraft.trim() === document.title) {
      setTitleDraft(document?.title ?? "");
      return;
    }
    const next = clone(document);
    next.title = titleDraft.trim().slice(0, 100);
    writeDocument(next);
  };

  /* ---------------- zoom ---------------- */

  useEffect(() => {
    const area = canvasAreaRef.current;
    if (!area || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      const style = getComputedStyle(area);
      const inner =
        area.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      setFitWidth(Math.max(200, Math.min(760, inner)));
    });
    observer.observe(area);
    return () => observer.disconnect();
  }, [showAllPages]);

  const changeZoom = (next: number, anchor?: { clientX: number; clientY: number }) => {
    const area = canvasAreaRef.current;
    const stage = stageRef.current;
    const target = clampZoom(next);
    if (area && stage) {
      const rect = stage.getBoundingClientRect();
      const areaRect = area.getBoundingClientRect();
      const cx = anchor ? anchor.clientX : areaRect.left + areaRect.width / 2;
      const cy = anchor ? anchor.clientY : areaRect.top + areaRect.height / 2;
      // Remember which point of the paper is under the cursor (or the centre).
      zoomAnchor.current = {
        fx: (cx - rect.left) / rect.width,
        fy: (cy - rect.top) / rect.height,
        cx: cx - areaRect.left,
        cy: cy - areaRect.top,
      };
    }
    setZoom(target);
  };
  const changeZoomRef = useRef(changeZoom);
  changeZoomRef.current = changeZoom;

  useLayoutEffect(() => {
    const anchor = zoomAnchor.current;
    const area = canvasAreaRef.current;
    const stage = stageRef.current;
    if (!anchor || !area || !stage) return;
    zoomAnchor.current = null;
    const areaRect = area.getBoundingClientRect();
    const rect = stage.getBoundingClientRect();
    // Keep that point of the paper where it was.
    area.scrollLeft += rect.left - areaRect.left + anchor.fx * rect.width - anchor.cx;
    area.scrollTop += rect.top - areaRect.top + anchor.fy * rect.height - anchor.cy;
  }, [zoom, pinchStep]);

  const onWheel = (event: WheelEvent<HTMLElement>) => {
    // Trackpad pinch arrives as wheel + ctrlKey; Ctrl/Cmd + wheel zooms too.
    if (!(event.ctrlKey || event.metaKey)) return;
    event.preventDefault();
    const factor = Math.exp(-event.deltaY * (event.deltaMode === 1 ? 0.05 : 0.0025));
    changeZoom(zoom * factor, event);
  };

  // React wheel listeners are passive; a native one is needed to stop page zoom.
  useEffect(() => {
    const area = canvasAreaRef.current;
    if (!area) return;
    const stop = (event: globalThis.WheelEvent) => {
      if (event.ctrlKey || event.metaKey) event.preventDefault();
    };
    area.addEventListener("wheel", stop, { passive: false });
    return () => area.removeEventListener("wheel", stop);
  }, [showAllPages]);

  // Pinch with two fingers (touch screens) or the Safari trackpad gesture
  // zooms the paper directly; the point between the fingers stays under them
  // and moving both fingers pans the view.
  useEffect(() => {
    const area = canvasAreaRef.current;
    if (!area || showAllPages) return;
    let pinch: { distance: number; zoom: number; fx: number; fy: number } | null = null;
    let gestureZoom: number | null = null;
    let frame = 0;
    let pending: { zoom: number; cx: number; cy: number } | null = null;
    const flush = () => {
      frame = 0;
      if (!pending || !pinch) return;
      const areaRect = area.getBoundingClientRect();
      zoomAnchor.current = {
        fx: pinch.fx,
        fy: pinch.fy,
        cx: pending.cx - areaRect.left,
        cy: pending.cy - areaRect.top,
      };
      setZoom(clampZoom(pending.zoom));
      setPinchStep(step => step + 1);
      pending = null;
    };
    const fingers = (event: TouchEvent) => {
      const [a, b] = [event.touches[0], event.touches[1]];
      return {
        distance: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY),
        cx: (a.clientX + b.clientX) / 2,
        cy: (a.clientY + b.clientY) / 2,
      };
    };
    const onTouchStart = (event: TouchEvent) => {
      if (event.touches.length !== 2) return;
      const stage = stageRef.current;
      if (!stage) return;
      const { distance, cx, cy } = fingers(event);
      const rect = stage.getBoundingClientRect();
      pinch = {
        distance: Math.max(1, distance),
        zoom: zoomRef.current,
        fx: (cx - rect.left) / rect.width,
        fy: (cy - rect.top) / rect.height,
      };
      event.preventDefault();
    };
    const onTouchMove = (event: TouchEvent) => {
      if (!pinch || event.touches.length !== 2) return;
      event.preventDefault();
      const { distance, cx, cy } = fingers(event);
      pending = { zoom: (pinch.zoom * distance) / pinch.distance, cx, cy };
      if (!frame) frame = requestAnimationFrame(flush);
    };
    const onTouchEnd = (event: TouchEvent) => {
      if (event.touches.length < 2) pinch = null;
    };
    // Safari only: trackpad pinch on the Mac (and the matching iPad gesture).
    type GestureEvent = Event & { scale: number; clientX: number; clientY: number };
    const onGestureStart = (event: Event) => {
      event.preventDefault();
      gestureZoom = zoomRef.current;
    };
    const onGestureChange = (event: Event) => {
      event.preventDefault();
      if (pinch || gestureZoom === null) return;
      const gesture = event as GestureEvent;
      changeZoomRef.current(gestureZoom * gesture.scale, gesture);
    };
    const onGestureEnd = (event: Event) => {
      event.preventDefault();
      gestureZoom = null;
    };
    const options = { passive: false } as const;
    area.addEventListener("touchstart", onTouchStart, options);
    area.addEventListener("touchmove", onTouchMove, options);
    area.addEventListener("touchend", onTouchEnd);
    area.addEventListener("touchcancel", onTouchEnd);
    area.addEventListener("gesturestart", onGestureStart, options);
    area.addEventListener("gesturechange", onGestureChange, options);
    area.addEventListener("gestureend", onGestureEnd, options);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      area.removeEventListener("touchstart", onTouchStart);
      area.removeEventListener("touchmove", onTouchMove);
      area.removeEventListener("touchend", onTouchEnd);
      area.removeEventListener("touchcancel", onTouchEnd);
      area.removeEventListener("gesturestart", onGestureStart);
      area.removeEventListener("gesturechange", onGestureChange);
      area.removeEventListener("gestureend", onGestureEnd);
    };
  }, [showAllPages]);

  /* ---------------- export ---------------- */

  const missingInDocument = (current: StudioDocument): MissingCharacter[] => {
    const seen = new Map<string, MissingCharacter>();
    for (const page of current.pages)
      for (const element of page.elements) {
        if (element.type !== "text" || !element.text) continue;
        const { items } = layoutTextElement(element, data.fonts);
        for (const item of missingCharacters(items, fontSource(element.fontId, data.fonts)))
          seen.set(item.ch, item);
      }
    return [...seen.values()];
  };

  const requestExport = () => {
    if (!document) return;
    const missing = missingInDocument(document);
    if (missing.length) setMissingForExport(missing);
    else setExportOpen(true);
  };

  const onEditorKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (!settings.shortcuts) return;
    const modifier = event.ctrlKey || event.metaKey;
    if (modifier && (event.key === "+" || event.key === "=")) {
      event.preventDefault();
      changeZoom(zoom * ZOOM_STEP);
      return;
    }
    if (modifier && event.key === "-") {
      event.preventDefault();
      changeZoom(zoom / ZOOM_STEP);
      return;
    }
    if (modifier && event.key === "0") {
      event.preventDefault();
      changeZoom(1);
      return;
    }
    if (isTextInput(event.target)) return;
    if (modifier && event.key.toLowerCase() === "z") {
      event.preventDefault();
      if (event.shiftKey) redo();
      else undo();
    }
  };

  const sourceFont = data.fonts.find(font => font.id === source?.fontId);
  const missingHere = useMemo(() => {
    void fontsReady;
    return document ? missingInDocument(document) : [];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [document, data.fonts, fontsReady]);

  if (!document || !currentPage || !source) {
    return (
      <div className="editor-empty">
        <EmptyState
          title={editorDefaults.notFound}
          description={editorDefaults.notFoundDescription}
          action={editorDefaults.backToDocuments}
          onAction={() => navigate("/dokumente")}
        />
        <button
          className="btn primary"
          onClick={() => {
            const next = createDocument();
            navigate(`/dokumente/${next.id}`);
          }}
        >
          <FilePlus2 size={16} />
          {t.addPage}
        </button>
      </div>
    );
  }

  const activePageNumber = currentPageIndex + 1;
  const dimensions = paperDimensions(currentPage.paper);
  const stageStyle = {
    "--page-ratio": `${dimensions.width} / ${dimensions.height}`,
    width: `${Math.round(fitWidth * zoom)}px`,
  } as CSSProperties;

  return (
    <section
      className="studio-editor"
      tabIndex={0}
      onKeyDown={onEditorKeyDown}
      aria-label={editorDefaults.editorLabel}
    >
      <header className="editor-header">
        <Link className="editor-back" href="/dokumente">
          <ArrowLeft size={17} />
          {t.back}
        </Link>
        <label className="editor-title">
          <span className="sr-only">{t.changeTitle}</span>
          <input
            value={titleDraft}
            onChange={event => {
              const value = event.target.value;
              setTitleDraft(value);
              const current = documentRef.current;
              if (current && value.trim())
                writeDocument({ ...current, title: value.slice(0, 100) });
            }}
            onBlur={saveTitle}
            onKeyDown={event => {
              if (event.key === "Enter") event.currentTarget.blur();
            }}
            maxLength={100}
            aria-label={t.changeTitle}
          />
        </label>
        <div className="editor-header-actions">
          <span className="editor-save">{t.saveState}</span>
          <button className="btn secondary small" onClick={undo} disabled={!undoHistory.length} title={t.undo}>
            <Undo2 size={16} />
            {t.undo}
          </button>
          <button className="btn secondary small" onClick={redo} disabled={!redoHistory.length} title={t.redo}>
            <Redo2 size={16} />
            {t.redo}
          </button>
          <button
            className={`btn secondary small preview-toggle ${showAllPages ? "active" : ""}`}
            onClick={() => setShowAllPages(value => !value)}
          >
            <PanelRight size={16} />
            {showAllPages ? t.editPage : t.overview}
          </button>
          <button className="btn primary small" onClick={requestExport}>
            <FileImage size={16} />
            {t.export}
          </button>
        </div>
      </header>

      <div className="editor-layout">
        <aside className="editor-pages" aria-label={t.pages}>
          <div className="editor-panel-heading">
            <div>
              <span className="eyebrow">{t.pages}</span>
              <strong>{document.pages.length}</strong>
            </div>
            <button className="icon-btn" title={t.addPage} aria-label={t.addPage} onClick={addPage}>
              <Plus size={17} />
            </button>
          </div>
          <div className="page-list">
            {document.pages.map((page, index) => (
              <article key={page.id} className={`page-thumb ${index === currentPageIndex ? "active" : ""}`}>
                <button
                  className="page-thumb-main"
                  onClick={() => setCurrentPageIndex(index)}
                  aria-current={index === currentPageIndex ? "page" : undefined}
                >
                  <PaperPreview page={page} fonts={data.fonts} pageNumber={index + 1} delay={250} revision={fontsReady} />
                  <span>
                    {t.page} {index + 1}
                  </span>
                </button>
              </article>
            ))}
          </div>
          <button className="btn secondary small page-add" onClick={addPage}>
            <Plus size={16} />
            {t.addPage}
          </button>
        </aside>

        <main
          ref={canvasAreaRef}
          className={`editor-canvas-area ${showAllPages ? "overview" : ""} ${zoom > 1 ? "zoomed" : ""}`}
          onWheel={showAllPages ? undefined : onWheel}
        >
          {showAllPages ? (
            <div className="all-pages-preview">
              {document.pages.map((page, index) => (
                <button
                  className={`all-page-card ${index === currentPageIndex ? "active" : ""}`}
                  key={page.id}
                  onClick={() => {
                    setCurrentPageIndex(index);
                    setShowAllPages(false);
                  }}
                >
                  <PaperPreview page={page} fonts={data.fonts} pageNumber={index + 1} revision={fontsReady} />
                  <span>
                    {t.page} {index + 1}
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <div className="page-workspace">
              <div className="zoom-controls" role="group" aria-label={t.zoom}>
                <button
                  className="icon-btn"
                  onClick={() => changeZoom(zoom / ZOOM_STEP)}
                  disabled={zoom <= ZOOM_MIN}
                  aria-label={t.zoomOut}
                  title={t.zoomOut}
                >
                  <ZoomOut size={16} />
                </button>
                <button className="zoom-value" onClick={() => changeZoom(1)} title={t.zoomFit} aria-label={t.zoomFit}>
                  {Math.round(zoom * 100)} %
                </button>
                <button
                  className="icon-btn"
                  onClick={() => changeZoom(zoom * ZOOM_STEP)}
                  disabled={zoom >= ZOOM_MAX}
                  aria-label={t.zoomIn}
                  title={t.zoomIn}
                >
                  <ZoomIn size={16} />
                </button>
                <button className="icon-btn" onClick={() => changeZoom(1)} aria-label={t.zoomFit} title={t.zoomFit}>
                  <Maximize size={15} />
                </button>
              </div>
              <div className="page-stage" ref={stageRef} style={stageStyle}>
                <PaperPreview
                  page={currentPage}
                  fonts={data.fonts}
                  pageNumber={activePageNumber}
                  className="editor-paper"
                  revision={fontsReady}
                />
              </div>
              <p className="page-caption">
                {t.page} {activePageNumber} · {dimensions.width} × {dimensions.height} mm
              </p>
            </div>
          )}
        </main>

        <aside className="editor-properties" aria-label={editorDefaults.properties}>
          <section className="properties-section">
            <div className="editor-panel-heading">
              <div>
                <span className="eyebrow">{t.documentSettings}</span>
                <strong>{t.wholeDocument}</strong>
              </div>
            </div>
            <div className="element-form">
              <label className="field">
                <span>{t.textContent}</span>
                <textarea
                  aria-label={t.textContent}
                  value={contentDraft}
                  onFocus={() => {
                    contentFocused.current = true;
                    if (!pendingSnapshot.current && documentRef.current)
                      pendingSnapshot.current = clone(documentRef.current);
                  }}
                  onChange={event => {
                    const value = event.target.value.slice(0, MAX_SOURCE_LENGTH);
                    setContentDraft(value);
                    scheduleContentRebuild(value);
                  }}
                  onBlur={() => {
                    contentFocused.current = false;
                  }}
                  rows={9}
                  maxLength={MAX_SOURCE_LENGTH}
                />
              </label>
              <SfStatus text={contentDraft} />
              <button className="btn secondary small text-apply" onClick={applyContentNow}>
                <RefreshCw size={14} />
                {t.applyText}
              </button>
              {buildError && (
                <p className="glyph-warning build-error" role="alert">
                  <AlertTriangle size={14} /> {buildError} {t.notUpdated}
                </p>
              )}
              <label className="field">
                <span>{t.font}</span>
                <select
                  aria-label={t.font}
                  value={source.fontId}
                  onChange={event => rebuild({ fontId: event.target.value })}
                >
                  {!data.fonts.some(font => font.id === source.fontId) && (
                    <option value={source.fontId} disabled>
                      {t.retiredFont}
                    </option>
                  )}
                  {data.fonts.map(font => (
                    <option value={font.id} key={font.id}>
                      {font.name}
                    </option>
                  ))}
                </select>
              </label>
              {missingHere.length > 0 && sourceFont && (
                <div className="glyph-warning">
                  <p>
                    {t.missingGlyphs} <strong>{missingHere.map(item => item.ch).join(" ")}</strong>
                  </p>
                  <button
                    className="btn secondary small"
                    onClick={() => navigate(addCharactersHref(sourceFont.id, missingHere, `/dokumente/${document.id}`))}
                  >
                    <PenLine size={14} /> {t.addMissing}
                  </button>
                </div>
              )}
              <div className="format-grid">
                <label className="field">
                  <span>{t.color}</span>
                  <input
                    type="color"
                    value={source.color}
                    onChange={event => rebuild({ color: event.target.value })}
                  />
                </label>
                <label className="field">
                  <span>{t.size}</span>
                  <NumberField
                    value={source.fontSize}
                    min={10}
                    max={96}
                    onChange={value => rebuild({ fontSize: value })}
                  />
                </label>
                <div className="align-controls" role="group" aria-label={t.alignment}>
                  {(
                    [
                      ["left", AlignLeft, t.left],
                      ["center", AlignCenter, t.center],
                      ["right", AlignRight, t.right],
                    ] as const
                  ).map(([value, Icon, label]) => (
                    <button
                      key={value}
                      className={`icon-btn ${source.align === value ? "active" : ""}`}
                      onClick={() => rebuild({ align: value })}
                      aria-label={label}
                      aria-pressed={source.align === value}
                      title={label}
                    >
                      <Icon size={16} />
                    </button>
                  ))}
                </div>
              </div>
              <CopyPromptCard />
            </div>
          </section>
          <section className="properties-section paper-editor-section">
            <div className="editor-panel-heading">
              <div>
                <span className="eyebrow">{t.paper}</span>
                <strong>{t.allPages}</strong>
              </div>
            </div>
            <PaperControls paper={source.paper} onChange={paper => rebuild({ paper })} compact />
          </section>
          {settings.shortcuts && (
            <p className="keyboard-hint">
              <Type size={14} />
              {t.keyboardHint}
            </p>
          )}
        </aside>
      </div>
      <ExportDialog
        document={document}
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        fonts={data.fonts}
        currentPageIndex={currentPageIndex}
      />
      <MissingGlyphsDialog
        open={missingForExport.length > 0}
        fontName={sourceFont?.name ?? ""}
        missing={missingForExport}
        continueLabel="Trotzdem exportieren"
        onClose={() => setMissingForExport([])}
        onContinue={() => {
          setMissingForExport([]);
          setExportOpen(true);
        }}
        onAdd={() => {
          const fontId = sourceFont?.id ?? source.fontId;
          setMissingForExport([]);
          navigate(addCharactersHref(fontId, missingForExport, `/dokumente/${document.id}`));
        }}
      />
    </section>
  );
}

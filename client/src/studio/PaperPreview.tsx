import { useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import type { FontProject, StudioPage } from "./types";
import {
  MAX_RENDER_PIXELS,
  pageAspectRatio,
  pagePixelDimensions,
  renderPage,
} from "./render";

export interface PaperPreviewProps {
  page: StudioPage;
  fonts?: FontProject[];
  className?: string;
  style?: CSSProperties;
  pageNumber?: number;
  /**
   * Waits this long after a change before redrawing. Small previews such as page
   * thumbnails use it so that typing does not redraw every page at once.
   */
  delay?: number;
  /** Changes when fonts were installed, so measurements are redone. */
  revision?: number;
}

/** Render scales snap to quarter steps, so small size changes do not redraw. */
const SCALE_STEP = 0.25;

/**
 * A canvas preview with the same renderer as the export. It is drawn at the
 * resolution it is actually shown at (CSS size × device pixel ratio), so it
 * stays sharp at every zoom level while thumbnails stay small and cheap.
 */
export default function PaperPreview({
  page,
  fonts = [],
  className = "",
  style,
  pageNumber = 1,
  delay = 0,
  revision = 0,
}: PaperPreviewProps) {
  const frameRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const busy = useRef(false);
  const latest = useRef<(() => Promise<void>) | null>(null);
  const drawn = useRef(false);
  const [displayWidth, setDisplayWidth] = useState(0);

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const measure = () => setDisplayWidth(frame.getBoundingClientRect().width);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(frame);
    return () => observer.disconnect();
  }, []);

  const base = pagePixelDimensions(page.paper);
  const ratio = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
  const wanted = displayWidth ? (displayWidth * ratio) / base.width : 1.25;
  const maxScale = Math.sqrt(MAX_RENDER_PIXELS / (base.width * base.height)) * 0.98;
  const scale = Math.min(
    maxScale,
    Math.max(SCALE_STEP, Math.ceil(wanted / SCALE_STEP) * SCALE_STEP)
  );

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const draw = async () => {
      let rendered: HTMLCanvasElement | undefined;
      try {
        rendered = await renderPage(page, fonts, scale, pageNumber);
        if (cancelled || !canvasRef.current) return;
        const canvas = canvasRef.current;
        if (canvas.width !== rendered.width || canvas.height !== rendered.height) {
          canvas.width = rendered.width;
          canvas.height = rendered.height;
        }
        const context = canvas.getContext("2d");
        context?.clearRect(0, 0, canvas.width, canvas.height);
        context?.drawImage(rendered, 0, 0);
        drawn.current = true;
      } catch {
        // The parent surface remains usable; export exposes the actionable error.
      } finally {
        // The offscreen copy is not needed any more; free its pixels at once.
        if (rendered) {
          rendered.width = 0;
          rendered.height = 0;
        }
      }
    };
    // Only one render per preview runs at a time; intermediate states that
    // arrive meanwhile are skipped and the newest one is drawn afterwards.
    const run = async () => {
      if (busy.current) {
        latest.current = draw;
        return;
      }
      busy.current = true;
      try {
        let next: (() => Promise<void>) | null = draw;
        while (next) {
          latest.current = null;
          await next();
          next = latest.current;
        }
      } finally {
        busy.current = false;
      }
    };
    const wait = drawn.current ? Math.max(delay, 60) : 0;
    if (wait > 0) timer = setTimeout(() => void run(), wait);
    else void run();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [page, fonts, pageNumber, delay, scale, revision]);

  return (
    <div
      ref={frameRef}
      className={`paper-preview ${className}`.trim()}
      style={{ aspectRatio: String(pageAspectRatio(page.paper)), ...style }}
      aria-label={`Vorschau Seite ${pageNumber}`}
    >
      <canvas ref={canvasRef} />
    </div>
  );
}

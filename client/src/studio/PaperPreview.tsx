import { useEffect, useRef } from "react";
import type { CSSProperties } from "react";
import type { FontProject, StudioPage } from "./types";
import { pageAspectRatio, renderPage } from "./render";

export interface PaperPreviewProps {
  page: StudioPage;
  fonts?: FontProject[];
  className?: string;
  style?: CSSProperties;
  pageNumber?: number;
  /**
   * Waits this long after a change before redrawing. Small previews such as page
   * thumbnails use it so that dragging or typing does not redraw every page.
   */
  delay?: number;
}

/** A responsive canvas preview with the exact same visual renderer as the export pipeline. */
export default function PaperPreview({
  page,
  fonts = [],
  className = "",
  style,
  pageNumber = 1,
  delay = 0,
}: PaperPreviewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const busy = useRef(false);
  const latest = useRef<(() => Promise<void>) | null>(null);
  const drawn = useRef(false);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const draw = async () => {
      let rendered: HTMLCanvasElement | undefined;
      try {
        rendered = await renderPage(page, fonts, 1.25, pageNumber);
        if (cancelled || !canvasRef.current) return;
        const canvas = canvasRef.current;
        canvas.width = rendered.width;
        canvas.height = rendered.height;
        const context = canvas.getContext("2d");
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
    if (delay > 0 && drawn.current) timer = setTimeout(() => void run(), delay);
    else void run();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [page, fonts, pageNumber, delay]);

  return (
    <div
      className={`paper-preview ${className}`.trim()}
      style={{ aspectRatio: String(pageAspectRatio(page.paper)), ...style }}
      aria-label={`Vorschau Seite ${pageNumber}`}
    >
      <canvas ref={canvasRef} />
    </div>
  );
}

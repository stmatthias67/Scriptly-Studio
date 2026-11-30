import { useState } from "react";
import { ArrowLeft, ChevronRight, FileText, Sparkles } from "lucide-react";
import { useLocation } from "wouter";
import { toast } from "sonner";
import { defaultHandwriting, useStudio } from "./store";
import { planLimits } from "./plan";
import { appCopy as c, de } from "./locales/app";
import { basePaper, createPage, createText, uid } from "./types";
import type { FontProject, PaperSettings, StudioPage } from "./types";
import {
  MAX_PAGINATED_PAGES,
  mmToPx,
  paginateText,
  pagePixelDimensions,
  textBoxOnPaper,
  textHeightOnPage,
} from "./render";
import { loadFontVariants } from "./font-engine";
import "./DocumentComposer.css";

function clonePaper(paper: PaperSettings): PaperSettings {
  return structuredClone(paper);
}

function paperForLineLayout(paper: PaperSettings): PaperSettings {
  return paper;
}

function generatedPages(
  text: string,
  paper: PaperSettings,
  fontId: string,
  color: string,
  fontSize: number,
  settings: ReturnType<typeof useStudio>["settings"]
): StudioPage[] | null {
  const pages: StudioPage[] = [];
  const remaining = text.trim();
  const linedPaper = paperForLineLayout(paper);
  const dimensions = pagePixelDimensions(linedPaper);
  const margin = mmToPx(Math.max(0, linedPaper.margin));
  const sheetBox = textBoxOnPaper(linedPaper, fontId, fontSize);
  const innerLeft = sheetBox?.x ?? Math.min(margin, dimensions.width / 3);
  const innerRight = sheetBox
    ? sheetBox.x + sheetBox.width
    : Math.max(innerLeft + 4, dimensions.width - margin);
  const firstLine = margin;
  const top = sheetBox
    ? sheetBox.y
    : linedPaper.type === "lined" || linedPaper.type === "custom"
      ? firstLine - fontSize * 0.72
      : margin;
  const bottom = dimensions.height - margin;
  const height = sheetBox?.height ?? Math.max(fontSize * 1.6, bottom - top);
  const lineHeight =
    sheetBox?.lineHeight ??
    (linedPaper.type === "lined" || linedPaper.type === "custom"
      ? Math.max(0.7, linedPaper.spacing / (fontSize / (96 / 25.4)))
      : settings.defaultLineHeight);
  const template = createText(
    { ...settings, defaultFontId: fontId },
    innerLeft,
    top
  );
  Object.assign(template, {
    text: remaining,
    fontId,
    color,
    fontSize,
    x: innerLeft,
    y: top,
    width: innerRight - innerLeft,
    height,
    lineHeight,
    letterSpacing: 0,
    paragraphSpacing: 0,
    locked: true,
  });
  // Every page offers the same writing area, so one height serves all pages.
  // The page edge is taken into account like in the editor's overflow check.
  const usable = textHeightOnPage(template, linedPaper);
  const chunks = remaining ? paginateText(template, usable, usable) : [];
  if (chunks === null) return null;
  for (const chunk of chunks) {
    const page = createPage(clonePaper(linedPaper));
    page.elements.push({
      ...structuredClone(template),
      id: uid(),
      text: chunk,
    });
    pages.push(page);
  }
  if (!pages.length) {
    const page = createPage(clonePaper(linedPaper));
    const empty = createText(settings, innerLeft, top);
    empty.text = "";
    empty.fontId = fontId;
    empty.color = color;
    empty.fontSize = fontSize;
    empty.width = innerRight - innerLeft;
    empty.height = height;
    empty.lineHeight = lineHeight;
    page.elements.push(empty);
    pages.push(page);
  }
  return pages;
}

function FontOption({ font }: { font: FontProject }) {
  return <option value={font.id}>{font.name}</option>;
}

export default function DocumentComposer() {
  const { data, settings, createDocument, updateDocument } = useStudio();
  const [, navigate] = useLocation();
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [fontId, setFontId] = useState(() =>
    defaultHandwriting(data.fonts, settings.defaultFontId)
  );
  const [color, setColor] = useState(settings.defaultColor);
  const [fontSize, setFontSize] = useState(settings.defaultFontSize);
  const [paperId, setPaperId] = useState(() => {
    const requested = new URLSearchParams(window.location.search).get("blatt");
    return (
      data.templates.find(template => template.id === requested)?.id ??
      data.templates.find(
        template =>
          template.paper.background === settings.defaultPaper.background
      )?.id ??
      data.templates[0]?.id ??
      ""
    );
  });
  const paperChoices = data.templates;
  const selectedPaper =
    paperChoices.find(choice => choice.id === paperId)?.paper ??
    paperChoices[0]?.paper ??
    basePaper;

  const generate = async () => {
    if (!data.fonts.some(font => font.id === fontId)) {
      toast.error(
        "Erstelle zuerst eine eigene Handschrift unter „Meine Schriften“.",
        {
          action: {
            label: "Schrift erstellen",
            onClick: () => navigate("/schrift-erstellen"),
          },
        }
      );
      return;
    }
    if (!text.trim()) {
      toast.error("Bitte gib zuerst einen Text ein.");
      return;
    }
    // The handwriting must be installed before measuring where its baseline sits.
    await loadFontVariants(data.fonts);
    const pageLimit = planLimits(settings.plan).pages;
    const pages = generatedPages(
      text,
      selectedPaper,
      fontId,
      color,
      fontSize,
      settings
    );
    if (!pages) {
      toast.error(
        `Dieser Text bräuchte mehr als ${MAX_PAGINATED_PAGES} Seiten. Teile ihn bitte auf mehrere Dokumente auf.`
      );
      return;
    }
    if (pages.length > pageLimit) {
      toast.error(
        `Dein Text braucht ${pages.length} Seiten. Im kostenlosen Plan sind es höchstens ${pageLimit}. Kürze den Text oder wechsle zu Pro.`,
        { action: { label: "Pläne ansehen", onClick: () => navigate("/abo") } }
      );
      return;
    }
    const document = createDocument(selectedPaper);
    updateDocument({
      ...document,
      title: title.trim().slice(0, 100) || "Neues handschriftliches Dokument",
      pages,
      updatedAt: Date.now(),
    });
    toast.success("Dein Text liegt jetzt sauber auf den Linien.");
    navigate(`/dokumente/${document.id}`);
  };

  return (
    <main className="document-composer">
      <header className="composer-header">
        <button
          className="composer-back"
          onClick={() => navigate("/dokumente")}
        >
          <ArrowLeft size={17} /> {de.documents}
        </button>
        <div className="composer-step">
          <span className="step-active">1</span>
          <span /> <span>2</span> <span /> <span>3</span>
        </div>
      </header>
      <section className="composer-intro">
        <span className="composer-mark">
          <Sparkles size={19} />
        </span>
        <p className="eyebrow">Dein Text wird zum Blatt</p>
        <h1>
          Was möchtest du
          <br />
          <em>aufschreiben?</em>
        </h1>
        <p>
          Gib deinen Inhalt zuerst ganz in Ruhe ein. Danach bestimmst du
          Handschrift, Farbe und liniertes Papier – Scriptly setzt alles passend
          zusammen.
        </p>
      </section>
      <section className="composer-form" aria-label="Dokument vorbereiten">
        <label className="composer-field composer-title-field">
          <span>
            Dokumentname <small>optional</small>
          </span>
          <input
            value={title}
            onChange={event => setTitle(event.target.value)}
            maxLength={100}
            placeholder="z. B. Meine Notizen"
          />
        </label>
        <label className="composer-field composer-text-field">
          <span>Dein Text</span>
          <textarea
            value={text}
            onChange={event => setText(event.target.value.slice(0, 100000))}
            placeholder="Schreibe oder füge hier deinen Text ein …"
            autoFocus
            rows={12}
            maxLength={100000}
          />
          <small>
            {text.length.toLocaleString("de-DE")} Zeichen · Absätze bleiben
            erhalten
          </small>
        </label>
        <div className="composer-options">
          <label className="composer-field">
            <span>Handschrift</span>
            <select
              value={fontId}
              onChange={event => setFontId(event.target.value)}
            >
              {!data.fonts.length && (
                <option value="">Noch keine eigene Handschrift</option>
              )}
              {data.fonts.map(font => (
                <FontOption key={font.id} font={font} />
              ))}
            </select>
          </label>
          <label className="composer-field">
            <span>Schriftfarbe</span>
            <span className="color-input-wrap">
              <input
                type="color"
                value={color}
                onChange={event => setColor(event.target.value)}
              />
              <code>{color.toUpperCase()}</code>
            </span>
          </label>
          <label className="composer-field">
            <span>Schriftgröße</span>
            <select
              value={fontSize}
              onChange={event => setFontSize(Number(event.target.value))}
            >
              {[22, 24, 26, 28, 30, 32, 36].map(size => (
                <option value={size} key={size}>
                  {size} px
                </option>
              ))}
            </select>
          </label>
          <label className="composer-field composer-paper-field">
            <span>Blatt</span>
            <select
              value={paperId}
              onChange={event => setPaperId(event.target.value)}
            >
              {paperChoices.map(choice => (
                <option value={choice.id} key={choice.id}>
                  {choice.name}
                </option>
              ))}
            </select>
            <small>
              Der Text wird automatisch auf die Linien des Blatts gesetzt.
              Eigene Blätter stellst du im Papier-Studio ein.
            </small>
          </label>
        </div>
        <div className="composer-actions">
          <div>
            <FileText size={18} />
            <span>
              <strong>Bereit zum Generieren</strong>
              <small>Danach kannst du alles noch im Editor anpassen.</small>
            </span>
          </div>
          <button
            className="btn primary composer-generate"
            onClick={generate}
            disabled={!text.trim()}
          >
            <Sparkles size={17} /> Generieren <ChevronRight size={17} />
          </button>
        </div>
      </section>
    </main>
  );
}

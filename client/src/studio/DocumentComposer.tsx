import { useEffect, useState } from "react";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowLeft,
  ChevronRight,
  FileText,
  Sparkles,
} from "lucide-react";
import { useLocation } from "wouter";
import { toast } from "sonner";
import { defaultHandwriting, useStudio } from "./store";
import { planLimits } from "./plan";
import { appCopy as c, de } from "./locales/app";
import { basePaper } from "./types";
import type { DocumentSource, FontProject } from "./types";
import { loadFontVariants } from "./font-engine";
import {
  buildFailureMessage,
  buildPages,
  MAX_SOURCE_LENGTH,
} from "./document-builder";
import { invalidateTextLayouts, type MissingCharacter } from "./text-render";
import MissingGlyphsDialog, { addCharactersHref } from "./MissingGlyphsDialog";
import { CopyPromptCard, SfStatus } from "./SfAssist";
import "./DocumentComposer.css";

const DRAFT_KEY = "scriptly-composer-draft";
const FONT_SIZES = [16, 18, 20, 22, 24, 26, 28, 30, 32, 36, 40, 48];

interface ComposerDraft {
  title: string;
  text: string;
  fontId: string;
  color: string;
  fontSize: number;
  align: DocumentSource["align"];
  paperId: string;
}

function readDraft(): Partial<ComposerDraft> {
  try {
    const raw = sessionStorage.getItem(DRAFT_KEY);
    return raw ? (JSON.parse(raw) as Partial<ComposerDraft>) : {};
  } catch {
    return {};
  }
}

function writeDraft(draft: ComposerDraft | null) {
  try {
    if (draft) sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    else sessionStorage.removeItem(DRAFT_KEY);
  } catch {
    // Without session storage the draft simply is not kept.
  }
}

function FontOption({ font }: { font: FontProject }) {
  return <option value={font.id}>{font.name}</option>;
}

export default function DocumentComposer() {
  const { data, settings, createDocument, updateDocument } = useStudio();
  const [, navigate] = useLocation();
  const [draft] = useState(readDraft);
  const [title, setTitle] = useState(draft.title ?? "");
  const [text, setText] = useState(draft.text ?? "");
  const [fontId, setFontId] = useState(() =>
    data.fonts.some(font => font.id === draft.fontId)
      ? (draft.fontId as string)
      : defaultHandwriting(data.fonts, settings.defaultFontId)
  );
  const [color, setColor] = useState(draft.color ?? settings.defaultColor);
  const [fontSize, setFontSize] = useState(
    draft.fontSize ?? settings.defaultFontSize
  );
  const [align, setAlign] = useState<DocumentSource["align"]>(
    draft.align ?? "left"
  );
  const [missing, setMissing] = useState<MissingCharacter[]>([]);
  const [paperId, setPaperId] = useState(() => {
    const requested =
      new URLSearchParams(window.location.search).get("blatt") ??
      draft.paperId;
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
  const font = data.fonts.find(item => item.id === fontId);

  // The draft survives a detour to the font studio (missing characters).
  useEffect(() => {
    writeDraft({ title, text, fontId, color, fontSize, align, paperId });
  }, [title, text, fontId, color, fontSize, align, paperId]);

  const source = (): DocumentSource => ({
    text: text.slice(0, MAX_SOURCE_LENGTH),
    fontId,
    color,
    fontSize,
    align,
    paper: structuredClone(selectedPaper),
  });

  const create = async (checkMissing: boolean) => {
    if (!font) {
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
    // The handwriting must be installed before its letters can be measured.
    await loadFontVariants(data.fonts);
    invalidateTextLayouts();
    const pageLimit = planLimits(settings.plan).pages;
    const documentSource = source();
    const result = buildPages(documentSource, data.fonts, pageLimit);
    if (!result.ok) {
      toast.error(buildFailureMessage(result, pageLimit), {
        ...(result.reason === "page-limit"
          ? { action: { label: "Pläne ansehen", onClick: () => navigate("/abo") } }
          : {}),
      });
      return;
    }
    if (checkMissing && result.missing.length) {
      setMissing(result.missing);
      return;
    }
    const document = createDocument(selectedPaper);
    updateDocument({
      ...document,
      title: title.trim().slice(0, 100) || "Neues handschriftliches Dokument",
      pages: result.pages,
      source: { ...documentSource, fontStamp: font.updatedAt },
      updatedAt: Date.now(),
    });
    writeDraft(null);
    setMissing([]);
    const problems = result.diagnostics.length;
    toast.success(
      problems
        ? `Dein Dokument ist fertig. ${problems} Hinweis${problems === 1 ? "" : "e"} zum Scriptly Format findest du im Editor.`
        : "Dein Text liegt jetzt sauber auf den Linien."
    );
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
            onChange={event =>
              setText(event.target.value.slice(0, MAX_SOURCE_LENGTH))
            }
            placeholder="Schreibe oder füge hier deinen Text ein – auch Antworten einer KI im Scriptly Format …"
            autoFocus
            rows={12}
            maxLength={MAX_SOURCE_LENGTH}
          />
          <small>
            {text.length.toLocaleString("de-DE")} Zeichen · Absätze bleiben
            erhalten
          </small>
          <SfStatus text={text} />
        </label>
        <CopyPromptCard />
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
              {[...new Set([...FONT_SIZES, fontSize])]
                .sort((a, b) => a - b)
                .map(size => (
                <option value={size} key={size}>
                  {size} px
                </option>
              ))}
            </select>
          </label>
          <div className="composer-field">
            <span>Ausrichtung</span>
            <div className="composer-align" role="radiogroup" aria-label="Ausrichtung">
              {(
                [
                  ["left", AlignLeft, "Linksbündig"],
                  ["center", AlignCenter, "Zentriert"],
                  ["right", AlignRight, "Rechtsbündig"],
                ] as const
              ).map(([value, Icon, label]) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={align === value}
                  aria-label={label}
                  title={label}
                  className={`icon-btn ${align === value ? "active" : ""}`}
                  onClick={() => setAlign(value)}
                >
                  <Icon size={16} />
                </button>
              ))}
            </div>
          </div>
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
              <small>
                Inhalt, Schrift, Farbe, Größe, Ausrichtung und Papier kannst du
                danach im Editor jederzeit ändern.
              </small>
            </span>
          </div>
          <button
            className="btn primary composer-generate"
            onClick={() => void create(true)}
            disabled={!text.trim()}
          >
            <Sparkles size={17} /> Generieren <ChevronRight size={17} />
          </button>
        </div>
      </section>
      <MissingGlyphsDialog
        open={missing.length > 0}
        fontName={font?.name ?? ""}
        missing={missing}
        continueLabel="Trotzdem erstellen"
        onClose={() => setMissing([])}
        onContinue={() => void create(false)}
        onAdd={() =>
          navigate(addCharactersHref(fontId, missing, "/dokumente/neu"))
        }
      />
    </main>
  );
}

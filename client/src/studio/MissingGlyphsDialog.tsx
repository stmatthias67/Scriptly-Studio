import { PenLine } from "lucide-react";
import { Modal } from "./components";
import type { MissingCharacter } from "./text-render";

const replacementText: Record<MissingCharacter["replacement"], string> = {
  compose: "wird aus deinen Zeichen zusammengesetzt",
  symbol: "wird mit deinem Stift nachgezeichnet",
  fallback: "erscheint in einer Ersatzschrift",
};

/** Link into the font studio that opens the missing characters and leads back. */
export function addCharactersHref(fontId: string, missing: MissingCharacter[], back: string): string {
  const characters = missing.map(item => item.ch).join("");
  return `/schriften/${encodeURIComponent(fontId)}?zeichen=${encodeURIComponent(characters)}&zurueck=${encodeURIComponent(back)}`;
}

/**
 * Shown before a document is generated or exported when the handwriting
 * lacks characters the content uses. Lists every missing character, explains
 * how it would be written meanwhile and leads to the font studio.
 */
export default function MissingGlyphsDialog({
  open,
  fontName,
  missing,
  continueLabel,
  onAdd,
  onContinue,
  onClose,
}: {
  open: boolean;
  fontName: string;
  missing: MissingCharacter[];
  continueLabel: string;
  onAdd: () => void;
  onContinue: () => void;
  onClose: () => void;
}) {
  const groups = (["compose", "symbol", "fallback"] as const)
    .map(kind => ({ kind, items: missing.filter(item => item.replacement === kind) }))
    .filter(group => group.items.length);
  return (
    <Modal open={open} onClose={onClose} title="Fehlende Zeichen in deiner Handschrift">
      <div className="missing-glyphs">
        <p>
          In „{fontName}“ {missing.length === 1 ? "fehlt ein Zeichen" : `fehlen ${missing.length} Zeichen`}, die dein Dokument
          verwendet. Du kannst sie jetzt zeichnen – bereits gezeichnete Zeichen bleiben unverändert, und dein Dokument mit
          allen Einstellungen wartet auf dich.
        </p>
        {groups.map(group => (
          <section key={group.kind} className="missing-glyphs-group">
            <h3>{replacementText[group.kind]}</h3>
            <ul aria-label={replacementText[group.kind]}>
              {group.items.map(item => (
                <li key={item.ch} title={`U+${(item.ch.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, "0")}`}>
                  {item.ch}
                </li>
              ))}
            </ul>
          </section>
        ))}
        <p className="missing-glyphs-note">
          Wenn du fortfährst, schreibt Scriptly diese Zeichen vorerst wie oben beschrieben – sauber und an der richtigen
          Stelle. Im GoodNotes-Export bleibt alles andere echte Tinte.
        </p>
        <div className="missing-glyphs-actions">
          <button className="btn secondary" type="button" onClick={onContinue}>
            {continueLabel}
          </button>
          <button className="btn primary" type="button" onClick={onAdd}>
            <PenLine size={16} /> Zeichen jetzt ergänzen
          </button>
        </div>
      </div>
    </Modal>
  );
}

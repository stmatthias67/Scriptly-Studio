import { useDeferredValue, useMemo, useState } from "react";
import { AlertTriangle, Check, ClipboardCopy, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { SF_AI_PROMPT } from "./sf/prompt";
import { parseSf } from "./sf/parser";
import { SF_VERSION } from "./sf/ast";

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Older browsers / insecure contexts: copy through a hidden text field.
    const field = document.createElement("textarea");
    field.value = text;
    field.setAttribute("readonly", "");
    field.style.position = "fixed";
    field.style.opacity = "0";
    document.body.appendChild(field);
    field.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch {
      ok = false;
    }
    field.remove();
    return ok;
  }
}

/** „KI-Prompt kopieren“: puts the Scriptly Format instructions on the clipboard. */
export function CopyPromptCard() {
  const [copied, setCopied] = useState(false);
  return (
    <div className="sf-prompt-card">
      <span className="sf-prompt-icon">
        <Sparkles size={18} />
      </span>
      <div>
        <strong>Inhalte mit einer KI erstellen</strong>
        <p>
          Kopiere den Prompt und füge ihn in ChatGPT, Claude, Gemini oder eine andere KI ein. Danach bittest du sie ganz
          normal um Inhalte, etwa „Erstelle zehn Aufgaben zu Brüchen“. Ihre Antwort fügst du hier ins Inhaltsfeld ein –
          Scriptly erkennt das Scriptly Format (SF {SF_VERSION}) automatisch.
        </p>
      </div>
      <button
        type="button"
        className="btn secondary small"
        onClick={async () => {
          const ok = await copyText(SF_AI_PROMPT);
          if (ok) {
            setCopied(true);
            toast.success("KI-Prompt kopiert. Füge ihn jetzt in deine KI ein.");
            window.setTimeout(() => setCopied(false), 2500);
          } else toast.error("Der Prompt konnte nicht in die Zwischenablage kopiert werden.");
        }}
      >
        {copied ? <Check size={15} /> : <ClipboardCopy size={15} />}
        {copied ? "Kopiert" : "KI-Prompt kopieren"}
      </button>
    </div>
  );
}

/** Shows whether the content uses Scriptly Format and lists problems with line numbers. */
export function SfStatus({ text }: { text: string }) {
  const deferred = useDeferredValue(text);
  const parsed = useMemo(() => parseSf(deferred), [deferred]);
  const problems = parsed.diagnostics.filter(item => item.severity !== "info");
  const repairs = parsed.diagnostics.filter(item => item.severity === "info");
  const hasMath = parsed.blocks.length > 0 && JSON.stringify(parsed.blocks).match(/"t":"(frac|root|sup|sub|bigop)"/);
  if (!parsed.isSf && !hasMath) return null;
  return (
    <div className={`sf-status ${problems.length ? "has-problems" : ""}`} role="status">
      <span>
        {problems.length ? <AlertTriangle size={14} /> : <Check size={14} />}
        {parsed.isSf
          ? `Scriptly Format ${parsed.version ?? SF_VERSION} erkannt`
          : "Mathematische Schreibweise erkannt"}
        {problems.length
          ? ` · ${problems.length} Hinweis${problems.length === 1 ? "" : "e"}`
          : " · wird automatisch umgewandelt"}
      </span>
      {repairs.length > 0 && (
        <p className="sf-repairs">
          Automatisch korrigiert: {repairs.map(item => item.message).join(" ")}
        </p>
      )}
      {problems.length > 0 && (
        <ul>
          {problems.slice(0, 6).map((problem, index) => (
            <li key={index}>
              Zeile {problem.line}, Spalte {problem.column}: {problem.message}
            </li>
          ))}
          {problems.length > 6 && <li>… und {problems.length - 6} weitere.</li>}
        </ul>
      )}
    </div>
  );
}

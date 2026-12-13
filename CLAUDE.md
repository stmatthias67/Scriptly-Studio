# CLAUDE.md – Einstieg für neue Sitzungen

Scriptly Studio ist eine statische, local-first React-App (Vite, TypeScript): eigene Handschrift zeichnen, Texte im Scriptly Format in dieser Handschrift auf Papier setzen, als GoodNotes/PNG/JPEG exportieren. Kein Backend, keine Konten; Daten liegen in IndexedDB/localStorage.

## Zuerst lesen

1. [`README.md`](README.md) – Funktionen, Befehle, Projektstruktur, Routen, Tests.
2. [`docs/architektur.md`](docs/architektur.md) – Datenfluss Inhalt → Seiten → Renderer/Export, Datenmodell, Speicherorte, Konventionen.
3. [`TODO.md`](TODO.md) – was bewusst fehlt und was offen ist.
4. Bei Arbeit am Textformat: [`docs/scriptly-format.md`](docs/scriptly-format.md).

`ABSCHLUSSBERICHT.md`, `TESTBERICHT_README.md`, `plan.md` und `docs/dokument-werkzeugleiste.md` sind historisch – nicht als aktuellen Stand lesen.

## Wichtigste Orte

- Gesamte App-Logik: `client/src/studio/` (Textformat in `sf/`, deutsche Texte in `locales/`).
- Routen und Shell: `client/src/App.tsx`. Design-Tokens: `client/src/index.css`.
- `server/`, `shared/`, `drizzle/` und `client/src/{components,contexts,hooks,lib,_core}` werden **nicht** verwendet.

## Befehle

```bash
pnpm dev:static      # App auf Port 3000
pnpm check           # TypeScript
pnpm test            # Vitest (94 Tests)
pnpm build:static    # Build nach dist/public
```

Browser-Abläufe: `node tests/<name>.mjs` bei laufendem `pnpm dev:static` (Details im README). In Cloud-Sitzungen ist Chromium vorinstalliert: `PLAYWRIGHT_CHROMIUM_PATH=/opt/pw-browsers/chromium`; nicht `playwright install` ausführen.

## Regeln

- Oberfläche und Dokumentation auf Deutsch, Code und Kommentare auf Englisch; neue UI-Texte nur in `locales/`.
- Nichts als vorhanden beschreiben oder anzeigen, was nicht implementiert ist (in `plan.ts` mit `soon: true` markieren).
- Kein PDF-Export, keine freie Positionierung von Elementen – beides wurde bewusst entfernt.
- Neue Datenfelder auch in `backup.ts` (Validierung) und ggf. `storage.ts` (Reparatur beim Laden) berücksichtigen.
- Vor Commits: `pnpm check` und `pnpm test`; README/TODO bei Funktionsänderungen mitpflegen.

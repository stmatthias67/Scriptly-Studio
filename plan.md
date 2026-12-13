# Scriptly Studio – Ursprünglicher Plan und Gestaltungsrichtung

> **Historisches Dokument.** Dieser Plan stammt aus dem Projektbeginn. Der Abschnitt „Gestaltung“ gilt weiterhin; die übrigen Abschnitte sind in wesentlichen Punkten überholt. Der aktuelle Stand steht in [`README.md`](README.md) und [`docs/architektur.md`](docs/architektur.md).
>
> Seitdem geändert: kein PDF-Export mehr (stattdessen natives GoodNotes, PNG, JPEG) · keine frei positionierbaren Text-, Bild- und Formelemente mehr (Dokumente entstehen aus ihrem Inhalt im Scriptly Format) · automatischer Textfluss über beliebig viele Seiten ist umgesetzt · statt Papier-Presets mit Millimetermaßen gibt es drei Standardblätter und hochgeladene Blätter · Texte liegen in `client/src/studio/locales/` (nicht in `i18n.ts`) · Speicherlogik ist auf `store.tsx`, `storage.ts` und `backup.ts` aufgeteilt.

## Ausgangslage (ursprünglich)

Im ursprünglichen Arbeitsbereich lag nur die Anforderungsdatei, keine bestehende Anwendung. Das Projekt wurde mit React 19, TypeScript 5.9, Vite 7, pnpm 10.18 und einer vorbereiteten, nicht aktivierten Express/tRPC-Infrastruktur initialisiert. Die Beispieloberfläche wurde vollständig ersetzt; Konfiguration, Paketmanager, UI-Bibliotheken und Infrastruktur blieben erhalten.

## Architekturentscheidung (gilt weiterhin)

Eine wirklich funktionierende Local-first-Anwendung ohne vorgetäuschte Anmeldung oder Cloud-Synchronisierung: IndexedDB für den Arbeitsbereich, localStorage für kleine Einstellungen, Sicherungsdateien gegen Datenverlust, Client-Routen zum direkten Öffnen aller Arbeitsbereiche, statische Auslieferung mit `pnpm dev:static` und `pnpm build:static`. Keine unimplementierten Bedienelemente und keine falschen Downloads.

## Gestaltung – ruhiges Papieratelier (gilt weiterhin)

Minimalistische, elegante Richtung nach zeitgenössischen Schweizer Editorial-Oberflächen mit warmer Materialität: viel Weißraum, präzise Typografie, eine feste seitliche Navigation und asymmetrisch gewichtete Arbeitsbereiche statt eines gleichförmigen Verwaltungsrasters. Papierweiß (`--bg: #fbfaf7`) und weiche steingraue Flächen halten die Oberfläche ruhig; ein dunkles Salbeigrün (`--accent: #315c4c`, in den Einstellungen änderbar) kennzeichnet Handlung und Identität. Die Tokens stehen in `client/src/index.css`.

- **Schriften:** Manrope für die Oberfläche, Lora für redaktionelle Überschriften, Caveat ausschließlich als Beispiel- und Ersatzhandschrift, klar von eigenen Schriften unterschieden.
- **Marke:** eigene Feder-Marke mit „Scriptly“ und kleiner „STUDIO“-Zeile (`Brand` in `studio/components.tsx`, `client/public/favicon.svg`).
- **Positionierung und Sprache:** das persönliche digitale Papieratelier für Menschen, die ihre eigene Handschrift behalten wollen; ruhig, persönlich, präzise. Direkte, natürliche Sprache, etwa „Deine Gedanken. Deine Handschrift.“
- **Interaktion:** kurze, zurückhaltende Übergänge (etwa 160–220 ms) für Fokus, Hover und Panels; kein automatisches Rotieren, keine pulsierende Dekoration. Sichtbare Tastaturfokusse, echte Beschriftungen, mobile Navigation, stapelbare Einstellbereiche.
- **Dunkelmodus** verändert die Arbeitsoberfläche, nicht die tatsächliche Papierfarbe.

# Dashboard — Projektmanager-Ansicht

> Web-Dashboard für das Agent-Team mit zwei Sichten: Kanban-Projektansicht & Agenten-Visualisierung
>
> Erstellt: 2026-02-11 | PM: Paul 📋 | Maintainer: Fritz 🔧

## Übersicht

Das Dashboard zeigt alle aktiven Projekte und verbindet sie mit den zuständigen Agenten. Es dient als zentrales Sichtbarkeits-Tool für das Team.

## Architektur

### Datenquelle

- `projects/registry.json` (Workspace-Root)
- JSON-Format als Array von Projekt-Objekten
- Felder: `id`, `name`, `path`, `status`, `assignee`, `created`, `updated`, `progress`, `description`

### Frontend-Stack

- **Technik:** Pure HTML + CSS + JavaScript (keine Frameworks)
- **Theme:** Dunkles Theme (dark gray backgrounds, high contrast)
- **Dienste:** Lokal via `python3 -m http.server 8090`

### Sichten

#### 1. Projekt-Sicht (Kanban)

**Layout:**
- 3 Spalten: Geplant | In Arbeit | Fertig
- Projekt-Cards enthalten: Name, Assignee, Fortschritt, Status
- Klick → Detailansicht mit TODO-Items

**Card-Details (Modal/Overlay):**
- Name & Beschreibung
- Verantwortlicher (Assignee)
- Status (planned/active/completed)
- Fortschrittsbalken (0-100%)
- TODO-Liste (falls vorhanden)

#### 2. Agenten-Sicht

**Agenten-Darstellung:**
- Siegfried 🐉 (Chef/Hauptagent)
- Paul 📋 (Projektmanager)
- Fritz 🔧 (Software-Entwickler)
- Lisa 🔍 (Rechercheurin)

**Visual-Elemente:**
- Status-Bubbles pro Agent (Idle / Working / Done)
- Verbindungslinien für Auftragsstruktur
- Aktive Tasks/Karten verknüpft mit Agenten

**Auftragsfluss:**
```
Siegfried → Paul → Fritz und Lisa
```

### Status-Mapping

| Projektstatus | Kanban-Status | Farbe (CSS) |
|---------------|---------------|-------------|
| planned | Geplant | Gray |
| active | In Arbeit | Orange/Yellow |
| completed | Fertig | Green |

| Agent-Status | Bubble | Farbe (CSS) |
|--------------|--------|-------------|
| idle | 🟢 Idle | Light Green |
| working | 🔵 Working | Light Blue |
| done | 🟡 Done | Light Yellow |

## Struktur

```
projects/dashboard/
├── README.md          # Architektur-Dokumentation (dieses File)
├── TODO.md            # Konkrete Aufgaben-Liste für Fritz → implementiert in Phase 1-3
├── index.html         # Haupt-HTML-Datei (Phase 3)
├── css/
│   └── dark-theme.css # Dunkles Theme (Phase 1)
├── js/
│   ├── kanban-view.js    # Kanban-Board Logik (Phase 1)
│   ├── agents-view.js    # Agenten-Visualisierung (Phase 2)
│   ├── navigation.js     | Tab/Sidebar Navigation (Phase 3)
│   └── data.js           | Datenabfrage aus registry.json (Phase 3)
├── modules/
│   ├── kanban-view.css   | Styles für Kanban-Sicht (Phase 1)
│   ├── agents-view.css   | Styles für Agenten-Sicht (Phase 2)
│   └── navigation.css    | Styles für Navigation (Phase 3)
└── assets/
    ├── icons/            | Agent-Icons (emoji)
    └── fonts/            | Optional: eigene Fonts
```

## Deployment

### Lokales Hosting

```bash
cd /home/alf/.openclaw/workspace/projects/dashboard
python3 -m http.server 8090
```

Dann im Browser öffnen: `http://localhost:8090`

### Start-Projekt (wenn Fritz fertig ist)

```bash
# In Fritz' Projekt-Registry ergänzen
projects/registry.json:
{
  "id": "dashboard",
  "name": "Agent-Dashboard",
  "path": "projects/dashboard/",
  "status": "active",
  "assignee": "fritz",
  ...
}
```

## Team-Zuordnung

| Rolle | Agent | Tasks |
|-------|-------|-------|
| Chef/Hauptagent | Siegfried 🐉 | Projektanforderungen definieren, Endabnahme |
| Projektmanager | Paul 📋 | Projektplannung, Anforderungen formulieren, QA |
| Software-Entwickler | Fritz 🔧 | Frontend-Implementierung, Bugfixes |
| Rechercheurin | Lisa 🔍 | Technologien recherchieren, Lösungen finden |

## Historie

| Datum | Version | Änderung |
|-------|---------|----------|
| 2026-02-11 | 1.0 | Initial planen von Paul 📋 |
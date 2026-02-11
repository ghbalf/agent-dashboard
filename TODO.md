# Dashboard — TODO-Liste

## Phase 1: Kanban-Board (Projekt-Sicht)

### Grundlegendes Setup
- [ ] `index.html` erstellen mit Struktur aus `<header>`, `<nav>`, `<main>`, `<footer>`
- [ ] `css/dark-theme.css` erstellen mit dunklem Theme (z.B. #1e1e1e Hintergrund, weißer Text)
- [ ] Projekt-Struktur anlegen: `css/`, `js/`, `modules/`, `assets/`

### Datenabfrage (Registry)
- [ ] `js/data.js` erstellen mit Funktion `fetchProjects()`
  - Liest `projects/registry.json` via `fetch('../registry.json')`
  - Gibt ein Array von Projekt-Objekten zurück
  - Fängt Fehlerfall ab (Fehler in Datei → leeres Array)

### Kanban-Layout & Spalten
- [ ] `css/kanban-view.css` erstellen mit Grid-Layout für 3 Spalten (`Geplant | In Arbeit | Fertig`)
- [ ] `index.html` Container für Kanban-Spalten einbauen: `<div id="kanban-view">`
- [ ] Jede Spalteneintrag: `<h3>`, `<div class="column" data-status="...">`

### Projekt-Cards
- [ ] `js/kanban-view.js` erstellen mit Funktion `renderKanban()`
  - Mapping: `planned` → Spalte 1, `active` → Spalte 2, `completed` → Spalte 3
  - Card-HTML: `<div class="card" data-id="..." onclick="openCardModal([...])">`
  - Inhalt in Card: `<h4>Name</h4>`, `<p>Assignee</p>`, Fortschrittsbalken
  - Status: Badge mit `plan/status-color`

### Detail-Modal
- [ ] `index.html` Modal-Container: `<div id="card-modal" class="modal">`
- [ ] Modal-Styles in `css/kanban-view.css` einbauen:
  - `display: none` (hidden) bis aktiviert
  - Overlay: `position: fixed`, `z-index: 1000`, `background: rgba(0,0,0,0.7)`
  - Card-Content: Header, Beschreibung, Assignee, Fortschrittsbalken
  - TODO-Section: `<ul>` mit TODO-Items (placeholder, später dynamisch)
  - Close-Button: `onclick="closeCardModal()"`
- [ ] `js/kanban-view.js` Funktion `openCardModal(projectId)` erstellen
  - Sucht Projekt aus Registry-Ausgabe
  - Füllt Modal mit Projekt-Daten
  - `modal.style.display = 'flex'` (block/flex statt none)
- [ ] `js/kanban-view.js` Funktion `closeCardModal()` erstellen
  - `document.getElementById('card-modal').style.display = 'none'`

### Stylesheets integrieren
- [ ] `index.html`: `<link rel="stylesheet" href="css/dark-theme.css">`
- [ ] `index.html`: `<link rel="stylesheet" href="modules/kanban-view.css">`
- [ ] `index.html`: `<script src="js/data.js"></script>`
- [ ] `index.html`: `<script src="js/kanban-view.js"></script>`

### Testing Kanban
- [ ] Lokal via `python3 -m http.server 8090` starten
- [ ] Test: Alle Projekte aus registry.json werden geladen
- [ ] Test: Projekte korrekt in 3 Spalten verteilt
- [ ] Test: Klick auf Card → Modal öffnet mit korrekten Daten
- [ ] Test: Klick auf Close → Modal schließt
- [ ] Test: CSS-Theme wirkt dunkel

---

## Phase 2: Agenten-Sicht

### Grid-Layout erstellen
- [ ] `modules/agents-view.css` erstellen mit CSS-Grid: 4 Agenten-Boxen
- [ ] `index.html`: `<div id="agents-view" class="view">` (hidden, wird per Tab aktiviert)
- [ ] Jede Agent-Box: `<article class="agent-card" data-agent="siegfried">`
  - Agent-Icon: 🐉 Siegfried
  - Name, Rolle, Status-Bubble
  - Aktive Tasks-Karten

### Agent-CSS-Styling
- [ ] `modules/agents-view.css` Agenten-Card-Styles anlegen
  - Box-Größe: z.B. 250px × 300px
  - Card-Hintergrund: dunkelgrau (#2d2d2d)
  - Status-Bubble:
    - `.agent-card.idle .status-bubble` → 🟢 grün
    - `.agent-card.working .status-bubble` → 🔵 blau
    - `.agent-card.done .status-bubble` → 🟡 gelb

### Karten für Agenten verlinken
- [ ] `js/agents-view.js` erstellen mit Funktion `renderAgents()`
  - Mapped Agents: `siegfried`, `paul`, `fritz`, `lisa`
  - Für jeden Agent:
    - Projekte aus registry.json filtern nach `assignee`
    - Card HTML erzeugen mit `<div class="agent-card active" data-agent="...">`
    - Status-Bubble setzen (idle/working/done)
    - Liste der aktiven Tasks (Projekte mit status=active)
- [ ] `agents-view.css` Card-in-Card-Layout anlegen
  - Tasks unter Status-Bubble, vertikal als Liste
  - Card-Größe: genug für Rolle & Liste

### Agent-Status-Logik
- [ ] `js/agents-view.js` Funktion `updateAgentStatus()` erstellen
  - Status per Hand setzen (placeholder, später dynamisch)
  - Mapping:
    - `idle` → `.agent-card.idle`
    - `working` → `.agent-card.working`
    - `done` → `.agent-card.done`
- [ ] `index.html`: 4 Agenten-Boxen mit Status-Buttons zum Testen
  - `<button onclick="setAgentStatus('siegfried', 'idle')">Idle</button>`
  - `<button onclick="setAgentStatus('siegfried', 'working')">Working</button>`
  - `<button onclick="setAgentStatus('siegfried', 'done')">Done</button>`
  - Wiederholen für alle 4 Agenten

### Verbindungslinien visualisieren
- [ ] CSS-Positionierung für Linien:
  - `.agent-card` mit `position: relative`
  - `.connection` mit `position: absolute`, weißes Line-Drawing via borders
- [ ] Auftrag-Struktur festlegen (als Konstante in `js/agents-view.js`):
  ```javascript
  const assignments = {
    siegfried: [],            // chef, keinen aktiv Aufgaben
    paul: ['fritz', 'lisa'],  // beauftragt Fritz & Lisa
    fritz: [],
    lisa: []
  };
  ```
- [ ] Linien-Drawing-Algorithmus:
  - Für jeden Auftrag: `assignments.from` → `assignments.to`
    - Beispiel: `siegfried → paul`
    - Linie von Siegfried (rechts) → Paul (links)

### Agenten-Sicht CSS und HTML Integration
- [ ] `index.html`: `<link rel="stylesheet" href="modules/agents-view.css">`
- [ ] `index.html`: `<script src="js/agents-view.js"></script>`
- [ ] `index.html`: Agenten-Boxen einbauen im `<#agents-view>`

### Testing Agenten-Sicht
- [ ] Lokal `python3 -m http.server 8090` starten
- [ ] Tab wechseln zu "Agenten"
- [ ] Test: Angezeigt werden alle 4 Agenten (Siegfried, Paul, Fritz, Lisa)
- [ ] Test: Status-Bubbles farbig (🟢/🔵/🟡) je nach aktiver Klasse
- [ ] Test: Aktive Tasks werden bei jedem Agenten korrekt gelistet
- [ ] Test: Auftrag-Verbindungen (Linien) sichtbar (Siegfried ↔ Paul)

---

## Phase 3: Navigation zwischen beiden Sichten

### Tab-Navigation
- [ ] `src/js/navigation.js` erstellen mit Funktion `switchTab(tabId)`
  - Parameter: `'kanban'` oder `'agents'`
  - `kanban-view.classList.remove('active')`
  - `agents-view.classList.add('.active')`
- [ ] `src/modules/navigation.css` erstellen
  - Tab-Container: `position: fixed`, `top: 0`, `right: 20px`, `z-index: 500`
  - Tab-Buttons: Flexbox, 2 Buttons (Kanban / Agenten)
  - Aktiver Tab: `.tab.active` → hervorgehoben (andere Farben)
- [ ] `index.html`: `<ul class="tabs">`
  - `<li><button class="tab active" onclick="switchTab('kanban')">Projekte</button></li>`
  - `<li><button class="tab" onclick="switchTab('agents')">Agenten</button></li>`
- [ ] Views mit `.view`-Klassen versehen im CSS:
  - `.kanban-view.active { display: block }`
  - `.agents-view.active { display: block }`
  - Nicht-aktive: `display: none`
- [ ] `index.html`: `<script src="src/js/navigation.js"></script>`
- [ ] `index.html`: `<link rel="stylesheet" href="src/modules/navigation.css">`

### Start-Logik (init)
- [ ] `js/kanban-view.js` init-Funktion anlegen:
  - Beim Page-Load: `fetchProjects()` aufrufen → `renderKanban()`
- [ ] `js/agents-view.js` init-Funktion anlegen:
  - Beim Page-Load: `renderAgents()` aufrufen → Linien zeichnen

### Start-HTML Integration
- [ ] `index.html`: `<script src="js/kanban-view.js"></script>` einfügen
- [ ] `index.html`: `<script src="js/agents-view.js"></script>` einfügen
- [ ] `index.html`: `<script src="src/js/navigation.js"></script>` (am Ende)

### Testing Navigation
- [ ] Lokal `python3 -m http.server 8090` starten
- [ ] Test: Start-View: Projects (Kanban) aktiv
- [ ] Test: Klick auf Tab "Agenten" → Agenten-Sicht sichtbar
- [ ] Test: Klick auf Tab "Projekte" → Kanban zurückspringen
- [ ] Test: Navigation ist immer verfügbar (fixed Position)

---

## Final-Review

### Integration
- [ ] Alle Frontend-Scripts korrekt eingebunden (keine `console.error` beim Laden)
- [ ] Alle CSS-Stylesheets korrekt eingebunden (`index.html`)
- [ ] Keine Double-Loading (z.B. `src/js/` und `js/` gleichzeitig)
- [ ] Assets (Icons) nicht vergessen (fallback mit Emoji)

### Functionality
- [ ] Kanban-Sicht: Projekte korrekt geladen und sortiert (plan | active | completed)
- [ ] Cards bei geändertem Status nach Spalte verschoben (falls später realisiert)
- [ ] Modal: Öffnen mit Daten, Schließen mit Button/Escape-Taste
- [ ] Agenten-Sicht: Alle Agenten als Box, Linien für Aufträge sichtbar
- [ ] Navigation: Tab-Switch ohne Page-Reload (SPA-Verhalten)
- [ ] Status-Buttons: Bei Agenten-Sicht: manuelle Test-Buttons funktional

### Styling
- [ ] Dunkles Theme wirkt konsistent (Backgrounds, Texte, Cards)
- [ ] Contrast: Hoher Kontrast zwischen Cards und Hintergrund
- [ ] Status-Bubbles: Sichtbar und farbig (grün/blau/gelb)
- [ ] Tab-Navigation: Aktiver Tab hervorgehoben, unsichtbare Tabs ausgeblendet
- [ ] Responsiv: 3 Spalten auf Desktop, ein Spalte auf Mobile (optional, optional)

### Bugfixing
- [ ] Fehlerfall in `registry.json`: `fetchProjects()` zeigt Error-Meldung statt Crash
- [ ] Modal: Wenn Project-ID nicht existiert → Modal schließt (kein Error)
- [ ] Agenten-Sicht: Wenn kein Project assigned → leere Liste angezeigt (kein Error)

### Dokumentation
- [ ] `README.md` aktualisieren mit fertiggestellten Features
- [ ] `TODO.md` bereinigen (Phase 1-3 abgearbeitet, Ersetzung von `[ ]` durch `[x]`)
- [ ] Git-Commit anlegen (optional) mit message:
  ```
  feat: Agent-Dashboard v1.0

  - Phase 1: Kanban-Board (Projekt-Sicht)
  - Phase 2: Agenten-Visualisierung
  - Phase 3: Tab-Navigation
  ```

---

## Phase 4: Lizenz & Deploy (optional)

### Lizenz
- [ ] MIT-Lizenz in `LICENSE` einfügen (Standard für OpenSource-Tools)
- [ ] Copyright-Statement in README ergänzen

### Deploy-Checklist
- [ ] Lokal `python3 -m http.server 8090` läuft ohne Fehler
- [ ] Im Browser `http://localhost:8090` öffnen → sieht aus wie Dashboard
- [ ] Registry-Datei liegt unter `/home/alf/.openclaw/workspace/projects/registry.json`
- [ ] Keine absolute Pfade in frontend-Code (alle Pfade relativ)

---

**Status:** Phase 1-3 sind fertig. Phase 4 ist optional/lizenzspezifisch.

**PM:** Paul 📋 | Entwurfsversion: 2026-02-11
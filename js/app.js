// Agent Dashboard - Main Application

let projects = [];
let councilDecisions = [];
let allProtocols = [];
let activeProjectFilter = null;
let cronJobsData = { jobs: [] };
let heartbeatData = { entries: [] };
let systemStatusData = { components: [] };

const AGENTS = {
    fredi:     { name: 'Fredi',     emoji: '👨‍💻', role: 'Der Boss' },
    siegfried: { name: 'Siegfried', emoji: '🐉',  role: 'KI-Assistent' },
    paul:      { name: 'Paul',     emoji: '📋',  role: 'Projektmanager' },
    fritz:     { name: 'Fritz',    emoji: '🔧',  role: 'Entwickler' },
    lisa:      { name: 'Lisa',     emoji: '🔍',  role: 'Recherche' },
    max:       { name: 'Max',      emoji: '💰',  role: 'Finanzberater' },
    karl:      { name: 'Karl',     emoji: '🔨',  role: 'Hausmeister' }
};

const STATUS_LABELS = { planned: 'Geplant', active: 'In Arbeit', in_progress: 'In Arbeit', research_done: 'Recherche fertig', problem: 'Problem', done: 'Fertig', completed: 'Fertig', cancelled: 'Abgebrochen' };
const STATUS_ICONS  = { planned: '⚪', paused: '⏸️', active: '🔵', in_progress: '🔵', research_done: '🟣', problem: '🔴', done: '✅', completed: '✅', cancelled: '🚫' };
const STATUS_ORDER  = ['problem', 'active', 'in_progress', 'research_done', 'planned', 'paused', 'done', 'completed', 'cancelled'];

// Fabrik-Board (iframe, erzeugt von tools/fabrik/board.py): Spalten in voller Breite, je ein Pfeil am linken und
// rechten Ende der Titelzeile blättert um genau eine Spalte (Fredi 21.12.). Jede Spalte scrollt für sich, damit die
// Titelzeile mit den Pfeilen immer sichtbar bleibt.
const FABRIK_BOARD_CSS = `
body { margin: 0.75rem; position: relative; }
.board { margin: 0 2.9rem; height: calc(100vh - 4.5rem); align-items: stretch; }
.spalte { box-sizing: border-box; overflow-y: auto; padding-top: 0; }
.spalte h2 { position: sticky; top: 0; margin: 0 0 0.5rem; padding: 0.6rem 0; background: #e4e4e4; }
.blaettern { position: absolute; width: 2.4rem; height: 2.4rem; border: 1px solid #aaa; border-radius: 6px;
  background: #fff; color: #222; font-size: 1.5rem; line-height: 1; cursor: pointer; }
.blaettern:hover:enabled { background: #e3f0fb; border-color: #007acc; }
.blaettern:disabled { opacity: 0.3; cursor: default; }
.blaettern-links { left: 0; }
.blaettern-rechts { right: 0; }
`;
// Nur die Anzeige: In der Fabrik heißt die Stufe weiter „geliefert“
const FABRIK_SPALTENNAMEN = { 'geliefert': 'Tests laufen' };

function setupFabrikBoard(doc) {
    const board = doc.querySelector('.board');
    if (!board) return;
    const style = doc.createElement('style');
    style.textContent = FABRIK_BOARD_CSS;
    doc.head.appendChild(style);

    const columns = [...board.querySelectorAll('.spalte')];
    columns.forEach(col => {
        const name = FABRIK_SPALTENNAMEN[col.dataset.stufe];
        const title = col.querySelector('h2');
        if (name && title) title.textContent = title.textContent.replace(col.dataset.stufe, name);
    });
    if (!columns.length) return;

    const positions = () => columns.map(c => c.offsetLeft - columns[0].offsetLeft);
    const maxScroll = () => board.scrollWidth - board.clientWidth;
    let target = null; // Ziel einer laufenden Bewegung, damit schnelles Klicken je Klick eine Spalte zählt
    const makeButton = (cls, sign, label, direction) => {
        const button = doc.createElement('button');
        button.className = 'blaettern ' + cls;
        button.type = 'button';
        button.textContent = sign;
        button.title = label;
        button.setAttribute('aria-label', label);
        button.style.top = board.offsetTop + 'px';
        button.onclick = () => {
            const from = target ?? board.scrollLeft;
            const next = direction > 0
                ? positions().find(x => x > from + 2)
                : positions().filter(x => x < from - 2).pop();
            if (next === undefined) return;
            target = Math.min(next, maxScroll());
            board.scrollTo({ left: target, behavior: 'smooth' });
        };
        doc.body.appendChild(button);
        return button;
    };
    const left = makeButton('blaettern-links', '‹', 'Eine Spalte nach links', -1);
    const right = makeButton('blaettern-rechts', '›', 'Eine Spalte nach rechts', 1);
    const update = () => {
        left.disabled = board.scrollLeft <= 2;
        right.disabled = board.scrollLeft >= maxScroll() - 2;
    };
    board.addEventListener('scroll', update);
    board.addEventListener('scrollend', () => { target = null; update(); });
    doc.defaultView.addEventListener('resize', update);
    update();
}

// Das Board füllt genau den Platz unter dem Systemstatus. Wäre es höher, scrollte die Seite und der
// Systemstatus verdeckte die Titelzeile mit den Pfeilen.
function fitFabrikFrame() {
    const frame = document.getElementById('fabrik-frame');
    if (!frame || !frame.offsetParent) return;
    frame.style.display = 'block';
    frame.style.height = '300px';
    let scrolled = 0;
    for (let el = frame.parentElement; el; el = el.parentElement) scrolled += el.scrollTop;
    const top = frame.getBoundingClientRect().top + scrolled;
    const padding = parseFloat(getComputedStyle(document.querySelector('.main-content')).paddingBottom) || 0;
    frame.style.height = Math.max(420, Math.floor(window.innerHeight - top - padding - 4)) + 'px';
}
window.addEventListener('resize', fitFabrikFrame);

function loadFabrikBoard() {
    const frame = document.getElementById('fabrik-frame');
    frame.onload = () => { fitFabrikFrame(); if (frame.contentDocument) setupFabrikBoard(frame.contentDocument); };
    frame.src = 'data/fabrik-board.html?t=' + Date.now();
}

// Design guide page (S-062), rebuilt every minute by cron into data/leitfaden/.
// Load it only once per visit so periodic re-renders keep the scroll position.
function loadLeitfaden() {
    const frame = document.getElementById('leitfaden-frame');
    if (frame.dataset.loaded) return;
    frame.dataset.loaded = '1';
    frame.src = 'data/leitfaden/index.html?t=' + Date.now();
}

// Normalize status to column key: planned | active | done
function statusToColumn(status) {
    if (status === 'done' || status === 'completed' || status === 'cancelled') return 'done';
    if (status === 'planned' || status === 'paused') return 'planned';
    return 'active'; // in_progress, active, research_done, problem → all "In Arbeit"
}

// Fetch projects from registry.json
async function loadProjects() {
    try {
        const response = await fetch('registry.json');
        if (!response.ok) throw new Error('HTTP ' + response.status);
        const data = await response.json();
        projects = Array.isArray(data) ? data : (data.projects || []);
    } catch (error) {
        console.error('Error loading registry.json:', error);
        projects = [];
    }
    projects.forEach(p => {
        if (p.progress !== undefined && p.progress <= 1) p.progress = Math.round(p.progress * 100);
    });
}

// Load Council Decisions from council-decisions.json
async function loadCouncilDecisions() {
    try {
        const response = await fetch('council-decisions.json');
        if (!response.ok) throw new Error('HTTP ' + response.status);
        const data = await response.json();
        councilDecisions = data.decisions || [];
    } catch (error) {
        console.error('Error loading council-decisions.json:', error);
        councilDecisions = [];
    }
}

// ── Protocols ───────────────────────────────────────────

async function loadProtocols() {
    try {
        const response = await fetch('/protocols/');
        let protocolFiles = [];

        if (response.ok) {
            const html = await response.text();
            const parser = new DOMParser();
            const doc = parser.parseFromString(html, 'text/html');
            const links = doc.querySelectorAll('a[href$=".md"]');
            links.forEach(link => {
                protocolFiles.push(link.getAttribute('href'));
            });
        }

        // Fallback: try known files
        if (protocolFiles.length === 0) {
            protocolFiles = ['2026-03-23.md'];
        }

        allProtocols = [];
        for (const file of protocolFiles) {
            try {
                const resp = await fetch(`/protocols/${file}`);
                if (resp.ok) {
                    const content = await resp.text();
                    const date = file.replace('.md', '');
                    const projectsFound = extractProjectsFromProtocol(content);
                    allProtocols.push({
                        file,
                        date,
                        content,
                        projects: projectsFound,
                        displayDate: formatProtocolDate(date)
                    });
                }
            } catch (e) {
                console.error(`Failed to load ${file}:`, e);
            }
        }

        allProtocols.sort((a, b) => b.date.localeCompare(a.date));
    } catch (e) {
        console.error('Failed to load protocols:', e);
        allProtocols = [];
    }
}

function extractProjectsFromProtocol(content) {
    const projects = new Set();
    const matches = content.match(/\b([A-Z]{3,}[A-Z0-9_]*)\b/g);
    if (matches) {
        matches.forEach(m => {
            if (m.length >= 4 && !['HTTP', 'HTTPS', 'HTML', 'JSON', 'YAML', 'TODO', 'UUID', 'API', 'URL', 'SQL', 'CSS', 'DOM', 'UTC'].includes(m)) {
                projects.add(m);
            }
        });
    }
    return Array.from(projects);
}

function formatProtocolDate(dateStr) {
    const [year, month, day] = dateStr.split('-');
    const date = new Date(year, month - 1, day);
    return date.toLocaleDateString('de-DE', {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric'
    });
}

function renderProtocolList() {
    const list = document.getElementById('protocol-list');
    if (!list) return;

    if (allProtocols.length === 0) {
        list.innerHTML = '<div class="protocol-item"><p>Keine Protokolle gefunden.</p></div>';
        return;
    }

    list.innerHTML = allProtocols.map((p, index) => `
        <div class="protocol-item" data-index="${index}" data-date="${p.date}" data-projects="${p.projects.join(',')}">
            <div class="protocol-date">${p.displayDate}</div>
            <div class="protocol-tags">
                ${p.projects.slice(0, 3).map(tag => `<span class="protocol-tag">${tag}</span>`).join('')}
            </div>
        </div>
    `).join('');

    list.querySelectorAll('.protocol-item').forEach(item => {
        item.addEventListener('click', () => {
            const index = parseInt(item.dataset.index);
            showProtocol(index);
            list.querySelectorAll('.protocol-item').forEach(i => i.classList.remove('active'));
            item.classList.add('active');
        });
    });
}

function showProtocol(index) {
    const protocol = allProtocols[index];
    if (!protocol) return;

    const viewer = document.getElementById('protocol-viewer');
    if (viewer && typeof marked !== 'undefined') {
        viewer.innerHTML = marked.parse(protocol.content);
    }
}

function filterProtocols(searchQuery, projectFilter) {
    const items = document.querySelectorAll('.protocol-item');
    items.forEach(item => {
        const index = parseInt(item.dataset.index);
        const protocol = allProtocols[index];
        if (!protocol) return;

        let matchesSearch = true;
        let matchesProject = true;

        if (searchQuery) {
            matchesSearch = protocol.content.toLowerCase().includes(searchQuery) ||
                           protocol.date.includes(searchQuery) ||
                           protocol.displayDate.toLowerCase().includes(searchQuery);
        }

        if (projectFilter) {
            matchesProject = protocol.projects.includes(projectFilter);
        }

        item.classList.toggle('hidden', !(matchesSearch && matchesProject));
    });
}

function renderProjectFilters() {
    const container = document.getElementById('project-filters');
    if (!container) return;

    const allProjects = new Set();
    allProtocols.forEach(p => p.projects.forEach(proj => allProjects.add(proj)));

    if (allProjects.size === 0) return;

    Array.from(allProjects).sort().forEach(project => {
        const btn = document.createElement('button');
        btn.className = 'tag-filter';
        btn.textContent = project;
        btn.addEventListener('click', () => {
            if (btn.classList.contains('active')) {
                btn.classList.remove('active');
                activeProjectFilter = null;
            } else {
                container.querySelectorAll('.tag-filter').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                activeProjectFilter = project;
            }
            const searchQuery = document.getElementById('protocol-search')?.value.toLowerCase() || '';
            filterProtocols(searchQuery, activeProjectFilter);
        });
        container.appendChild(btn);
    });
}

// ── Cron Jobs ───────────────────────────────────────────

async function loadCronJobs() {
    try {
        const response = await fetch('data/cron-history.json');
        if (!response.ok) throw new Error('HTTP ' + response.status);
        cronJobsData = await response.json();
    } catch (error) {
        console.error('Error loading cron-history.json:', error);
        cronJobsData = { jobs: [] };
    }
}

function formatDuration(ms) {
    if (ms < 1000) return `${ms}ms`;
    if (ms < 60000) return `${(ms / 1000).toFixed(1)}s`;
    return `${(ms / 60000).toFixed(1)}min`;
}

function formatDateTime(isoString) {
    const date = new Date(isoString);
    return date.toLocaleString('de-DE', {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit'
    });
}

function formatClockTime(isoString) {
    if (!isoString) return '';
    const date = new Date(isoString);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleTimeString('de-DE', {
        hour: '2-digit',
        minute: '2-digit'
    });
}

function formatTimeoutSeconds(seconds) {
    const value = Number(seconds);
    if (!Number.isFinite(value) || value <= 0) return '';
    if (value < 60) return `${value}s`;
    if (value % 60 === 0) return `${value / 60} min`;
    return `${(value / 60).toFixed(1)} min`;
}

function renderCronJobs() {
    const container = document.getElementById('cron-jobs-container');
    if (!container) return;

    const jobs = cronJobsData.jobs || [];
    if (jobs.length === 0) {
        container.innerHTML = '<p style="color: var(--text-secondary)">Keine Cron-Jobs gefunden.</p>';
        return;
    }

    // Sort: enabled first, then by errors
    const sortedJobs = [...jobs].sort((a, b) => {
        if (a.enabled === b.enabled) return (b.consecutiveErrors || 0) - (a.consecutiveErrors || 0);
        return a.enabled ? -1 : 1;
    });

    container.innerHTML = sortedJobs.map(job => {
        const lastRun = job.runs && job.runs[0];
        const hasErrors = job.consecutiveErrors > 0;
        const statusClass = job.enabled ? (hasErrors ? 'error' : 'enabled') : 'disabled';
        const statusText = job.enabled ? (hasErrors ? `❌ ${job.consecutiveErrors} Fehler` : '✅ Aktiv') : '🚫 Disabled';

        return `
        <div class="cron-job-card ${job.enabled ? '' : 'disabled'}">
            <div class="cron-job-header">
                <div class="cron-job-name">${job.name}</div>
                <div class="cron-job-status ${statusClass}">${statusText}</div>
            </div>
            <div class="cron-schedule">${job.schedule}</div>
            <div class="cron-job-meta">
                <span>🎯 ${job.sessionTarget || 'main'}</span>
                ${lastRun ? `<span>🕐 ${formatDateTime(lastRun.date)}</span>` : ''}
            </div>
            <button class="cron-runs-toggle" onclick="toggleCronRuns('${job.id}')">
                📋 ${job.runs ? job.runs.length : 0} Runs anzeigen
            </button>
            <div id="cron-runs-${job.id}" class="cron-runs-list">
                ${(job.runs || []).map(run => `
                    <div class="cron-run-item">
                        <div class="cron-run-header">
                            <span class="cron-run-date">${formatDateTime(run.date)}</span>
                            <span class="cron-run-status ${run.status}">${run.status === 'ok' ? '✅ OK' : '❌ Error'}</span>
                        </div>
                        <div class="cron-run-meta">
                            <span>⏱️ ${formatDuration(run.durationMs)}</span>
                            ${run.model ? `<span>🤖 ${run.model}</span>` : ''}
                            ${run.tokens ? `<span>🔤 ${run.tokens.toLocaleString()} Tokens</span>` : ''}
                        </div>
                        ${run.summary ? `<div class="cron-run-summary">${run.summary}</div>` : ''}
                    </div>
                `).join('')}
            </div>
        </div>
        `;
    }).join('');
}

function toggleCronRuns(jobId) {
    const runsList = document.getElementById(`cron-runs-${jobId}`);
    if (runsList) {
        runsList.classList.toggle('expanded');
    }
}

// ── Heartbeat ───────────────────────────────────────────

async function loadHeartbeat() {
    try {
        const response = await fetch('data/heartbeat-log.json');
        if (!response.ok) throw new Error('HTTP ' + response.status);
        heartbeatData = await response.json();
    } catch (error) {
        console.error('Error loading heartbeat-log.json:', error);
        heartbeatData = { entries: [] };
    }
}

async function loadSystemStatus() {
    try {
        const response = await fetch('data/system-status.json');
        if (!response.ok) throw new Error('HTTP ' + response.status);
        systemStatusData = await response.json();
    } catch (error) {
        console.error('Error loading system-status.json:', error);
        systemStatusData = { components: [] };
    }
}

// Escape HTML for safe interpolation into innerHTML templates.
function escapeHtml(value) {
    if (value == null) return '';
    return String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function renderMqttStatus(live) {
    const el = document.getElementById('mqtt-status');
    if (!el) return;
    const status = (live && live.connectionStatus) || 'idle';
    const labels = {
        idle: 'MQTT idle',
        connecting: 'MQTT connecting…',
        connected: 'LIVE',
        disconnected: 'MQTT disconnected',
        error: 'MQTT error'
    };
    el.className = 'mqtt-status mqtt-status--' + status;
    const label = el.querySelector('.mqtt-status__label');
    if (label) label.textContent = labels[status] || status;
    el.title = live && live.lastError
        ? `${labels[status]} — ${live.lastError}`
        : labels[status] || status;
}

function renderLiveHealth(live) {
    const container = document.getElementById('heartbeat-live');
    if (!container) return;

    if (!live || (!live.system && !live.backup && !live.agentsSummary
                  && Object.keys(live.agents || {}).length === 0)) {
        container.innerHTML = '';
        return;
    }

    const cards = [];

    if (live.system && live.system.data) {
        const d = live.system.data;
        const statusClass = escapeHtml(live.system.status || 'ok');
        cards.push(`
            <div class="live-card live-card--${statusClass}">
                <div class="live-card__title">🖥️ System <span class="live-badge">${escapeHtml(d.hostname || '—')}</span></div>
                <div class="live-card__grid">
                    <div><span class="live-k">Disk</span><span class="live-v">${d.disk_used_percent != null ? d.disk_used_percent.toFixed(1) + '%' : '—'}</span></div>
                    <div><span class="live-k">RAM</span><span class="live-v">${d.memory_used_percent != null ? d.memory_used_percent.toFixed(1) + '%' : '—'}</span></div>
                    <div><span class="live-k">Load</span><span class="live-v">${d.load_avg_1m != null ? d.load_avg_1m.toFixed(2) : '—'}</span></div>
                    <div><span class="live-k">Uptime</span><span class="live-v">${d.uptime_hours != null ? d.uptime_hours.toFixed(1) + 'h' : '—'}</span></div>
                </div>
            </div>`);
    }

    if (live.backup && live.backup.data) {
        const d = live.backup.data;
        const statusClass = escapeHtml(live.backup.status || 'ok');
        cards.push(`
            <div class="live-card live-card--${statusClass}">
                <div class="live-card__title">💾 Backup</div>
                <div class="live-card__grid">
                    <div><span class="live-k">Letztes</span><span class="live-v">${d.last_backup_age_hours != null ? d.last_backup_age_hours.toFixed(1) + 'h' : '—'}</span></div>
                    <div><span class="live-k">Anzahl</span><span class="live-v">${d.backup_count != null ? Number(d.backup_count) : '—'}</span></div>
                </div>
                ${d.message ? `<div class="live-card__msg">${escapeHtml(d.message)}</div>` : ''}
            </div>`);
    }

    if (live.agentsSummary && live.agentsSummary.data) {
        const d = live.agentsSummary.data;
        const statusClass = escapeHtml(live.agentsSummary.status || 'ok');
        cards.push(`
            <div class="live-card live-card--${statusClass}">
                <div class="live-card__title">👥 Agents Summary</div>
                <div class="live-card__grid">
                    <div><span class="live-k">Total</span><span class="live-v">${Number(d.total_agents) || 0}</span></div>
                    <div><span class="live-k">Online</span><span class="live-v ok">${Number(d.online) || 0}</span></div>
                    <div><span class="live-k">Idle</span><span class="live-v">${Number(d.idle) || 0}</span></div>
                    <div><span class="live-k">Offline</span><span class="live-v alert">${Number(d.offline) || 0}</span></div>
                </div>
            </div>`);
    }

    const agentEntries = Object.entries(live.agents || {});
    if (agentEntries.length > 0) {
        const rows = agentEntries.map(([id, ev]) => {
            const d = ev.data || {};
            const status = escapeHtml(d.status || 'unknown');
            const agentMeta = AGENTS[id] || { emoji: '❓', name: id };
            const lastSeen = d.last_seen_minutes != null
                ? `${d.last_seen_minutes.toFixed(1)} min`
                : '—';
            return `
                <div class="live-agent-row live-agent-row--${status}">
                    <span class="live-agent-name">${agentMeta.emoji} ${escapeHtml(agentMeta.name)}</span>
                    <span class="live-agent-status">${status}</span>
                    <span class="live-agent-last">${lastSeen}</span>
                    <span class="live-agent-task">${escapeHtml(d.current_task || '—')}</span>
                </div>`;
        }).join('');
        cards.push(`
            <div class="live-card live-card--span">
                <div class="live-card__title">📡 Agent Status (live)</div>
                <div class="live-agent-list">${rows}</div>
            </div>`);
    }

    container.innerHTML = cards.join('');
}

function renderHeartbeat() {
    const statsContainer = document.getElementById('heartbeat-stats');
    const timelineContainer = document.getElementById('heartbeat-timeline');
    if (!statsContainer || !timelineContainer) return;

    // Live MQTT section — renders regardless of static log state.
    const live = typeof getLiveHealthData === 'function' ? getLiveHealthData() : null;
    renderMqttStatus(live);
    renderLiveHealth(live);

    const entries = heartbeatData.entries || [];
    if (entries.length === 0) {
        // No static log — fall back to MQTT heartbeat event if we have it.
        if (live && live.heartbeat && live.heartbeat.data) {
            const hb = live.heartbeat.data;
            statsContainer.innerHTML = `
                <div class="heartbeat-stat-card">
                    <div class="heartbeat-stat-value ok">v${escapeHtml(hb.version || '—')}</div>
                    <div class="heartbeat-stat-label">Health-Checker</div>
                </div>
                <div class="heartbeat-stat-card">
                    <div class="heartbeat-stat-value">${Number(hb.interval_seconds) || '—'}s</div>
                    <div class="heartbeat-stat-label">Intervall</div>
                </div>`;
        } else {
            statsContainer.innerHTML = '<p style="color: var(--text-secondary)">Keine Heartbeat-Daten verfügbar.</p>';
        }
        timelineContainer.innerHTML = '';
        return;
    }

    // Stats
    const today = new Date().toISOString().split('T')[0];
    const todayEntries = entries.filter(e => e.time.startsWith(today));
    const okCount = entries.filter(e => e.result === 'HEARTBEAT_OK').length;
    const alertCount = entries.filter(e => e.result === 'alert').length;
    const avgDuration = entries.reduce((sum, e) => sum + e.durationMs, 0) / entries.length;

    statsContainer.innerHTML = `
        <div class="heartbeat-stat-card">
            <div class="heartbeat-stat-value">${todayEntries.length}</div>
            <div class="heartbeat-stat-label">Heute</div>
        </div>
        <div class="heartbeat-stat-card">
            <div class="heartbeat-stat-value">${Math.round(avgDuration)}ms</div>
            <div class="heartbeat-stat-label">Ø Dauer</div>
        </div>
        <div class="heartbeat-stat-card">
            <div class="heartbeat-stat-value ok">${okCount}</div>
            <div class="heartbeat-stat-label">OK</div>
        </div>
        <div class="heartbeat-stat-card">
            <div class="heartbeat-stat-value alert">${alertCount}</div>
            <div class="heartbeat-stat-label">Alerts</div>
        </div>
    `;

    // Timeline
    timelineContainer.innerHTML = `
        <div class="heartbeat-header">
            <span>Zeit</span>
            <span>Dauer</span>
            <span>Ergebnis</span>
            <span>Aktionen</span>
        </div>
        ${entries.map(entry => `
            <div class="heartbeat-row">
                <span class="heartbeat-time">${formatDateTime(entry.time)}</span>
                <span class="heartbeat-duration">${entry.durationMs}ms</span>
                <span class="heartbeat-result ${entry.result === 'HEARTBEAT_OK' ? 'ok' : 'alert'}">
                    ${entry.result === 'HEARTBEAT_OK' ? '✓ OK' : '⚠ Alert'}
                </span>
                <span class="heartbeat-actions">${entry.actions ? entry.actions.join(', ') : ''}</span>
            </div>
        `).join('')}
    `;
}

function formatRelativeTime(isoString) {
    if (!isoString) return 'kein Zeitstempel';
    const diffMs = Date.now() - new Date(isoString).getTime();
    const diffMin = Math.round(diffMs / 60000);
    if (diffMin <= 1) return 'gerade eben';
    if (diffMin < 60) return `vor ${diffMin} min`;
    const diffHours = Math.round(diffMin / 60);
    return `vor ${diffHours} h`;
}

function renderSystemOverview() {
    const grid = document.getElementById('system-status-grid');
    const updated = document.getElementById('system-status-updated');
    if (!grid || !updated) return;

    const live = typeof getLiveHealthData === 'function' ? getLiveHealthData() : null;
    const components = [...(systemStatusData.components || [])];

    if (live) {
        const mqttStatus = live.connectionStatus === 'connected'
            ? { id: 'mqtt', label: 'MQTT', status: 'ok', detail: 'Live verbunden' }
            : live.connectionStatus === 'connecting'
                ? { id: 'mqtt', label: 'MQTT', status: 'warn', detail: 'verbinde…' }
                : { id: 'mqtt', label: 'MQTT', status: 'error', detail: live.lastError || 'nicht verbunden' };
        components.push(mqttStatus);
    }

    if (components.length === 0) {
        grid.innerHTML = '<div class="system-chip system-chip--unknown">Keine Statusdaten</div>';
        updated.textContent = 'keine Daten';
        return;
    }

    updated.textContent = `Aktualisiert ${formatRelativeTime(systemStatusData.last_refresh)}`;
    grid.innerHTML = components.map(component => {
        const status = escapeHtml(component.status || 'unknown');
        const detail = escapeHtml(component.detail || '—');
        return `
            <div class="system-chip system-chip--${status}">
                <div class="system-chip__title">
                    <span class="system-chip__dot"></span>
                    <span>${escapeHtml(component.label || component.id || 'System')}</span>
                </div>
                <div class="system-chip__detail">${detail}</div>
            </div>
        `;
    }).join('');
}

function renderCurrentView() {
    const activeTab = document.querySelector('.nav-btn.active');
    if (!activeTab) return;

    const tab = activeTab.dataset.tab;
    switch (tab) {
        case 'projects': renderProjects(); break;
        case 'council': renderCouncilDecisions(); break;
        case 'protocols': renderProtocolList(); renderProjectFilters(); break;
        case 'docs': if (typeof renderDocsView === 'function') renderDocsView(); break;
        case 'fabrik': loadFabrikBoard(); break;
        case 'leitfaden': loadLeitfaden(); break;
        case 'cron': renderCronJobs(); break;
        case 'heartbeat': renderHeartbeat(); break;
        default: renderAgents();
    }
}

// ── Agents View ──────────────────────────────────────────

let apiAgentStatus = null;

async function fetchApiAgentStatus() {
    try {
        const r = await fetch('api/agent-status');
        if (r.ok) apiAgentStatus = await r.json();
        else apiAgentStatus = null;
    } catch { apiAgentStatus = null; }
}

// ── Agents View ──────────────────────────────────────────

async function renderAgents() {
    const grid = document.getElementById('agents-grid');
    grid.innerHTML = 'Lade Agenten-Status...';

    await fetchApiAgentStatus();
    const live = typeof getLiveHealthData === 'function' ? getLiveHealthData() : null;
    const agents = apiAgentStatus ? apiAgentStatus.agents : {};
    const storeUpdatedAt = apiAgentStatus ? apiAgentStatus.updatedAt : null;

    grid.innerHTML = '';

    Object.entries(AGENTS).forEach(([id, agent]) => {
        const assigned = projects.filter(p => p.assignee === id);
        const active   = assigned.filter(p => statusToColumn(p.status) === 'active');
        const currentTaskProject = assigned.find(p => p.currentTask);
        const hasActive = active.length > 0;
        const hasDone   = assigned.some(p => statusToColumn(p.status) === 'done');
        const apiData = agents[id] || null;
        const liveTask = live && live.agentTasks ? live.agentTasks[id] : null;
        const liveStatus = live && live.agentStatus ? live.agentStatus[id] : null;
        const healthAgent = live && live.agents ? live.agents[id] : null;

        // ── Status Logic (API first, MQTT fallback) ──
        let runtimeText = 'Unknown', runtimeClass = 'idle';
        let healthText = '';
        let errorBadge = '';
        let lastError = null;
        let currentTaskName = '';
        let currentTaskStartedAt = '';
        let currentTaskTimeoutSeconds = null;

        // Runtime status from API
        if (apiData) {
            runtimeText = apiData.runtimeStatus || 'unknown';
            runtimeClass = runtimeText === 'busy' ? 'working' : runtimeText === 'idle' ? 'idle' : 'idle';
            healthText = apiData.healthStatus || 'unknown';
            lastError = apiData.lastError || null;
            if (apiData.stickyError) {
                const cat = (apiData.lastError && apiData.lastError.category) || 'error';
                errorBadge = `<div class="error-badge">⚠ ${cat.replace('_', ' ')}</div>`;
            }
            if (apiData.currentTask && typeof apiData.currentTask === 'object') {
                currentTaskName = apiData.currentTask.taskName || apiData.currentTask.taskId || '';
                currentTaskStartedAt = apiData.currentTask.startedAt || '';
                currentTaskTimeoutSeconds = apiData.currentTask.timeoutSeconds || null;
            }
        }

        // MQTT fallback for current task name if not from API
        if (!currentTaskName && liveTask && liveTask.payload && (liveTask.event === 'start' || liveTask.event === 'heartbeat')) {
            currentTaskName = liveTask.payload.taskName || liveTask.payload.taskId || 'Task';
            currentTaskStartedAt = liveTask.payload.startedAt || liveTask.payload.timestamp || '';
            currentTaskTimeoutSeconds = liveTask.payload.timeoutSeconds || null;
        }

        // MQTT fallback only when API has no state yet.
        if (!apiData) {
            if (liveTask && liveTask.payload) {
                const evt = liveTask.event;
                if (evt === 'start' || evt === 'heartbeat') {
                    runtimeText = 'Busy'; runtimeClass = 'working';
                } else if (evt === 'complete') {
                    runtimeText = 'Idle'; runtimeClass = 'idle';
                } else if (evt === 'error') {
                    runtimeText = 'Error'; runtimeClass = 'done';
                    healthText = 'task_error';
                }
            } else if (liveStatus && liveStatus.payload) {
                const mq = liveStatus.payload.status || 'online';
                if (mq === 'busy') { runtimeText = 'Busy'; runtimeClass = 'working'; }
                else if (mq === 'offline') { runtimeText = 'Offline'; runtimeClass = 'done'; }
                else if (mq === 'idle') { runtimeText = 'Idle'; runtimeClass = 'idle'; }
                else { runtimeText = mq; }
            } else if (healthAgent && healthAgent.data) {
                const h = healthAgent.data.status || 'online';
                if (h === 'offline') { runtimeText = 'Offline'; runtimeClass = 'done'; }
                else if (h === 'idle') { runtimeText = 'Idle'; runtimeClass = 'idle'; }
                else { runtimeText = h; }
            }
        }

        // Labels
        const HEALTH_LABELS = {
            ok: 'OK', task_error: 'Task Error', comms_error: 'Comms Error',
            stale: 'Stale', unknown: 'Unknown'
        };
        const RUNTIME_LABELS = {
            busy: 'Busy', idle: 'Idle', unknown: 'Unknown', offline: 'Offline', error: 'Error'
        };
        const runtimeKey = String(runtimeText || 'unknown').toLowerCase();
        const healthKey = String(healthText || 'unknown').toLowerCase();
        const runtimeLabel = RUNTIME_LABELS[runtimeKey] || runtimeText;
        const healthLabel = HEALTH_LABELS[healthKey] || healthText || 'Unknown';

        let liveMetaHtml = '';
        if (currentTaskName) {
            const startedLabel = formatClockTime(currentTaskStartedAt);
            const timeoutLabel = formatTimeoutSeconds(currentTaskTimeoutSeconds);
            const taskMetaParts = [];
            if (startedLabel) taskMetaParts.push(`Start: ${escapeHtml(startedLabel)}`);
            if (timeoutLabel) taskMetaParts.push(`Max: ${escapeHtml(timeoutLabel)}`);
            const taskMetaHtml = taskMetaParts.length
                ? `<div class="current-task-meta">${taskMetaParts.join(' · ')}</div>`
                : '';
            liveMetaHtml = `<div class="current-project"><div class="current-project-label">Aktuelle Aufgabe:</div><div class="current-project-name">${escapeHtml(currentTaskName)}</div>${taskMetaHtml}</div>`;
        }

        // Status bar: always show Live + Health separately
        const healthClass = healthKey === 'ok' ? 'ok' : (healthKey === 'unknown' ? 'unknown' : 'error');
        const statusBar = `
            <div class="agent-live-status ${runtimeClass}">Live: ${escapeHtml(runtimeLabel)}</div>
            <div class="agent-health-status ${healthClass}">Health: ${escapeHtml(healthLabel)}</div>
        `;

        // Error reset button
        const resetBtn = apiData && apiData.stickyError
            ? `<button class="reset-btn" onclick="resetAgentError('${id}')">↺ Reset Fehler</button>`
            : '';

        const card = document.createElement('div');
        card.className = 'agent-card';

        // Current project highlight
        let currentProjectHtml = '';
        if (liveMetaHtml) {
            currentProjectHtml = liveMetaHtml;
        } else if (currentTaskProject) {
            const pct = currentTaskProject.progress || 0;
            currentProjectHtml = `<div class="current-project" onclick="openModal('${currentTaskProject.id}')"><div class="current-project-label">Arbeitet an:</div><div class="current-project-name">${escapeHtml(currentTaskProject.name)}</div><div class="progress-inline"><div class="progress-bar"><div class="progress-fill" style="width:${pct}%"></div></div><span class="progress-pct">${pct}%</span></div></div>`;
        }

        // Error details — nur anzeigen wenn Health nicht OK ist
        let errorDetailHtml = '';
        if (lastError && healthKey !== 'ok') {
            const msg = lastError.message || '';
            const cat = lastError.category || 'error';
            const at = lastError.at || '';
            errorDetailHtml = `<div class="error-detail"><strong>${cat.replace('_',' ')}:</strong> ${escapeHtml(msg.substring(0,200))}<br><em>${at}</em></div>`;
        }

        // Project list
        let projectListHtml = '';
        if (assigned.length > 0) {
            const sorted = [...assigned].sort((a, b) => STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status));
            projectListHtml = `<div class="projects-list"><ul>${sorted.map(p => {
                const icon = STATUS_ICONS[p.status] || '⚪';
                const pct = p.progress || 0;
                const cls = p.status === 'cancelled' ? ' cancelled' : '';
                return `<li onclick="openModal('${p.id}')" class="project-link${cls}">${icon} ${p.name} <span class="pct-badge">${pct}%</span></li>`;
            }).join('')}</ul></div>`;
        } else {
            projectListHtml = '<div class="projects-list"><p class="no-projects">Keine Projekte</p></div>';
        }

        card.innerHTML = `
            <div class="agent-avatar">${agent.emoji}</div>
            <h3>${agent.name}</h3>
            <div class="agent-role">${agent.role}</div>
            ${statusBar}
            ${errorBadge}
            ${errorDetailHtml}
            ${resetBtn}
            ${currentProjectHtml}
            ${projectListHtml}
        `;
        grid.appendChild(card);
    });

    if (storeUpdatedAt) {
        const footer = document.createElement('div');
        footer.className = 'agents-store-footer';
        footer.textContent = `Store: ${storeUpdatedAt}`;
        grid.appendChild(footer);
    }
}

// ── Projects View (Vertical) ────────────────────────────

function renderProjects() {
    const container = document.getElementById('projects-list');
    container.innerHTML = '';

    const columns = [
        { key: 'planned', label: '⚪ Geplant' },
        { key: 'active',  label: '🔵 In Arbeit' },
        { key: 'done',    label: '✅ Fertig' }
    ];

    columns.forEach(col => {
        const items = projects.filter(p => statusToColumn(p.status) === col.key);

        const column = document.createElement('div');
        column.className = 'project-column';

        column.innerHTML = `<h2 class="column-header">${col.label} <span class="count">(${items.length})</span></h2>`;

        items.forEach(p => {
            const agent = AGENTS[p.assignee] || { emoji: '❓', name: p.assignee };
            const pct = p.progress || 0;
            const isCancelled = p.status === 'cancelled';
            const row = document.createElement('div');
            row.className = 'project-row' + (isCancelled ? ' cancelled' : '');
            row.onclick = () => openModal(p.id);
            row.innerHTML = `
                <div class="project-row-name">${isCancelled ? '🚫 ' : ''}${p.name}</div>
                <div class="project-row-assignee">${agent.emoji} ${agent.name}</div>
                <div class="progress-inline">
                    <div class="progress-bar"><div class="progress-fill" style="width:${pct}%"></div></div>
                    <span class="progress-pct">${pct}%</span>
                </div>
            `;
            column.appendChild(row);
        });

        container.appendChild(column);
    });
}

// ── Modal ────────────────────────────────────────────────

function checkEndDateColor(endDateStr) {
    if (!endDateStr || endDateStr === '—' || endDateStr === '') {
        return { text: 'Kein Enddatum', color: 'var(--text-secondary)' };
    }

    // Parse end date
    const today = new Date();
    const endDateParts = endDateStr.split('.');
    if (endDateParts.length === 3) {
        const [day, month, year] = endDateParts;
        const endDate = new Date(`${year}-${month}-${day}`);
    } else {
        return { text: endDateStr, color: 'var(--text-secondary)' };
    }

    const daysUntilEnd = Math.ceil((endDate - today) / (1000 * 60 * 60 * 24));

    if (daysUntilEnd > 7) {
        return { text: `Geplantes Ende: ${endDateStr} (noch ${daysUntilEnd} Tage)`, color: 'var(--success)' };
    } else if (daysUntilEnd <= 0) {
        return { text: `Geplantes Ende: ${endDateStr} (überfällig um ${Math.abs(daysUntilEnd)} Tage)`, color: '#f44336' };
    } else {
        return { text: `Geplantes Ende: ${endDateStr} (noch ${daysUntilEnd} Tage)`, color: 'var(--warning)' };
    }
}

function openModal(projectId) {
    const project = projects.find(p => p.id === projectId);
    if (!project) return;

    const agent = AGENTS[project.assignee] || { emoji: '❓', name: project.assignee, role: '?' };
    const pct = project.progress || 0;
    const endDateInfo = checkEndDateColor(project.endDate);

    document.getElementById('modal-body').innerHTML = `
        <h2>${project.name}</h2>
        <p style="margin: 15px 0; color: var(--text-secondary);">${project.description || 'Keine Beschreibung verfügbar'}</p>

        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 15px; margin: 15px 0;">
            <div class="info-cell"><strong>Zuständig:</strong> ${agent.emoji} ${agent.name}</div>
            <div class="info-cell"><strong>Status:</strong> ${STATUS_LABELS[project.status] || project.status}</div>
            <div class="info-cell"><strong>Erstellt:</strong> ${project.created || '—'}</div>
            <div class="info-cell"><strong>Aktualisiert:</strong> ${project.updated || '—'}</div>
        </div>

        <div class="info-cell" style="margin: 15px 0;">
            <strong>Fortschritt: ${pct}%</strong>
            <div class="progress-bar" style="margin-top: 10px;">
                <div class="progress-fill" style="width: ${pct}%"></div>
            </div>
        </div>

        <div class="info-cell" style="margin: 15px 0; border-left: 4px solid ${endDateInfo.color}; padding-left: 10px;">
            <strong>📅 ${endDateInfo.text}</strong>
        </div>
    `;

    document.getElementById('modal').classList.add('show');
}

function closeModal() {
    document.getElementById('modal').classList.remove('show');
}

// ── Council Decisions View ────────────────────────────

function renderCouncilDecisions() {
    const container = document.getElementById('council-decisions');
    container.innerHTML = '';

    if (councilDecisions.length === 0) {
        container.innerHTML = '<p>Keine Council-Entscheidungen verfügbar.</p>';
        return;
    }

    councilDecisions.forEach(decision => {
        const decisionCard = document.createElement('div');
        decisionCard.className = 'decision-card';

        // Current date
        const today = new Date();
        const isNewDecision = decision.date.includes(String(today.getDate()));

        // Decision status styling
        const actionItemsHtml = decision.decisions.map(action => {
            const statusColor = action.status === 'umgesetzt' ? 'var(--success)' :
                               action.status === 'offen' ? 'var(--warning)' : 'var(--info)';
            const statusBg = action.status === 'umgesetzt' ? 'rgba(76,175,80,0.15)' :
                           action.status === 'offen' ? 'rgba(255,152,0,0.15)' :
                           'rgba(33,150,243,0.15)';
            const assigneeName = AGENTS[action.assignee] ? AGENTS[action.assignee].name : action.assignee;
            const assigneeEmoji = AGENTS[action.assignee] ? AGENTS[action.assignee].emoji : '';
            return `<li>
                <span style="color: ${statusColor}">●</span> ${action.action}
                <div style="font-size: 0.85rem; color: var(--text-secondary); margin-top: 2px;">
                    Status: <strong style="background: ${statusBg}; padding: 2px 6px; border-radius: 4px;">${action.status}</strong> •
                    Zuständig: ${assigneeEmoji} ${assigneeName}
                </div>
            </li>`;
        }).join('');

        const perspectivesHtml = decision.perspectives.map(p => `
            <div class="perspective-card">
                <strong>${p.role}:</strong> ${p.summary}
            </div>
        `).join('');

        const badgeClass = isNewDecision ? 'new-badge' : 'normal-badge';
        const badgeText = isNewDecision ? 'Neu' : '';

        decisionCard.innerHTML = `
            <div class="decision-header ${isNewDecision ? 'new-decision' : ''}">
                <span class="${badgeClass}">${badgeText}</span>
                <h3>${decision.question}</h3>
                <div class="decision-date">📅 ${decision.date}</div>
            </div>
            <div class="decision-body">
                <div class="perspectives-section">
                    <h4>🎨 Perspektiven-Zusammenfassung</h4>
                    <div class="perspectives-list">
                        ${perspectivesHtml}
                    </div>
                </div>
                <div class="decisions-section">
                    <h4>✅ Beschlüsse</h4>
                    <ul class="decisions-list">
                        ${actionItemsHtml}
                    </ul>
                </div>
            </div>
        `;

        container.appendChild(decisionCard);
    });
}

async function resetAgentError(agentId) {
    if (!confirm(`Fehler-Status für ${agentId} wirklich zurücksetzen?`)) return;
    try {
        const r = await fetch(`/api/agent-status/${agentId}/reset`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ actor: 'dashboard-user' })
        });
        if (r.ok) {
            // Re-fetch and re-render
            await fetchApiAgentStatus();
            renderAgents();
        } else {
            alert('Reset fehlgeschlagen: ' + r.status);
        }
    } catch(e) {
        alert('Reset fehlgeschlagen: ' + e);
    }
}

// ── Tabs ─────────────────────────────────────────────────

function switchTab(tabName) {
    document.querySelectorAll('.nav-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.tab === tabName);
    });
    document.querySelectorAll('.view').forEach(view => view.classList.remove('active'));

    const viewMap = {
        'agents': 'agents-view',
        'projects': 'projects-view',
        'council': 'council-view',
        'protocols': 'protocols-view',
        'docs': 'docs-view',
        'fabrik': 'fabrik-view',
        'leitfaden': 'leitfaden-view',
        'cron': 'cron-view',
        'heartbeat': 'heartbeat-view'
    };

    const viewId = viewMap[tabName];
    if (viewId) {
        document.getElementById(viewId).classList.add('active');
    }

    renderCurrentView();
}

// ── Init ─────────────────────────────────────────────────

document.addEventListener('DOMContentLoaded', async () => {
    await Promise.all([
        loadProjects(),
        loadCouncilDecisions(),
        loadProtocols(),
        loadCronJobs(),
        loadHeartbeat(),
        loadSystemStatus()
    ]);
    renderSystemOverview();
    renderCurrentView();

    // Start MQTT live client and re-render heartbeat view on updates
    // (only when the heartbeat tab is visible, to avoid unnecessary DOM work).
    if (typeof startMqttClient === 'function') {
        startMqttClient();
        if (typeof onLiveHealthUpdate === 'function') {
            onLiveHealthUpdate(() => {
                renderSystemOverview();
                const heartbeatView = document.getElementById('heartbeat-view');
                const agentsView = document.getElementById('agents-view');
                if (heartbeatView && heartbeatView.classList.contains('active')) {
                    renderHeartbeat();
                } else {
                    // Still update the small status dot even when tab inactive,
                    // so the user sees connection state if they switch to it.
                    renderMqttStatus(getLiveHealthData());
                }
                if (agentsView && agentsView.classList.contains('active')) {
                    renderAgents();
                }
            });
        }
    }

    document.querySelectorAll('.nav-btn').forEach(btn => {
        btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });
    document.getElementById('modal').addEventListener('click', e => {
        if (e.target.id === 'modal') closeModal();
    });
    document.addEventListener('keydown', e => {
        if (e.key === 'Escape') closeModal();
    });
    document.getElementById('protocol-search')?.addEventListener('input', (e) => {
        filterProtocols(e.target.value.toLowerCase(), activeProjectFilter);
    });

    setInterval(async () => {
        await loadSystemStatus();
        renderSystemOverview();
    }, 60000);
});

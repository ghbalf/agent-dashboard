// Agent-Dashboard — app.js
const AGENTS = {
  siegfried: { name: 'Siegfried', emoji: '🐉', role: 'Chef' },
  paul:     { name: 'Paul',      emoji: '📋', role: 'Projektmanager' },
  fritz:    { name: 'Fritz',     emoji: '🔧', role: 'Entwickler' },
  lisa:     { name: 'Lisa',      emoji: '🔍', role: 'Recherche' }
};

const STATUS_MAP = { planned: 'planned-cards', active: 'working-cards', done: 'done-cards' };

let projects = [];

async function init() {
  try {
    const res = await fetch('../registry.json');
    projects = await res.json();
  } catch (e) {
    projects = [];
    console.error('registry.json nicht geladen:', e);
  }
  renderKanban();
  renderAgents();
  setupTabs();
}

function renderKanban() {
  Object.values(STATUS_MAP).forEach(id => document.getElementById(id).innerHTML = '');
  projects.forEach(p => {
    const col = STATUS_MAP[p.status] || STATUS_MAP.planned;
    const pct = Math.round((p.progress || 0) * 100);
    const agent = AGENTS[p.assignee] || { emoji: '❓', name: p.assignee };
    const card = document.createElement('div');
    card.className = 'project-card';
    card.onclick = () => openModal(p.id);
    card.innerHTML = `
      <h3>${p.name}</h3>
      <div class="assignee">${agent.emoji} ${agent.name}</div>
      <div class="progress-container">
        <div style="display:flex;justify-content:space-between;font-size:0.8rem;margin-bottom:4px">
          <span>Fortschritt</span><span>${pct}%</span>
        </div>
        <div class="progress-bar"><div class="progress-fill" style="width:${pct}%"></div></div>
      </div>`;
    document.getElementById(col).appendChild(card);
  });
}

function renderAgents() {
  Object.entries(AGENTS).forEach(([id, agent]) => {
    const el = document.getElementById('agent-' + id);
    if (!el) return;
    const assigned = projects.filter(p => p.assignee === id);
    const active = assigned.filter(p => p.status === 'active');
    const statusEl = el.closest('.agent-card').querySelector('.agent-status');
    if (active.length > 0) {
      statusEl.textContent = 'Working';
      statusEl.className = 'agent-status working';
    } else {
      statusEl.textContent = 'Idle';
      statusEl.className = 'agent-status idle';
    }
    if (assigned.length === 0) {
      el.innerHTML = '<p style="color:var(--text-secondary);font-size:0.85rem">Keine Projekte</p>';
    } else {
      el.innerHTML = `<h4>Projekte (${assigned.length})</h4><ul>${assigned.map(p => {
        const pct = Math.round((p.progress||0)*100);
        const dot = p.status === 'done' ? '✅' : p.status === 'active' ? '🔵' : '⚪';
        return `<li>${dot} ${p.name} <span style="color:var(--text-secondary)">(${pct}%)</span></li>`;
      }).join('')}</ul>`;
    }
  });
}

function openModal(id) {
  const p = projects.find(x => x.id === id);
  if (!p) return;
  const pct = Math.round((p.progress||0)*100);
  const agent = AGENTS[p.assignee] || { emoji: '❓', name: p.assignee };
  const statusLabel = { planned: 'Geplant', active: 'In Arbeit', done: 'Fertig' }[p.status] || p.status;
  document.getElementById('modal-body').innerHTML = `
    <h2 style="margin-bottom:15px">${p.name}</h2>
    <p style="margin-bottom:10px;color:var(--text-secondary)">${p.description || 'Keine Beschreibung'}</p>
    <table style="width:100%;margin:15px 0;font-size:0.95rem">
      <tr><td style="color:var(--text-secondary);padding:5px 0">Status</td><td>${statusLabel}</td></tr>
      <tr><td style="color:var(--text-secondary);padding:5px 0">Assignee</td><td>${agent.emoji} ${agent.name}</td></tr>
      <tr><td style="color:var(--text-secondary);padding:5px 0">Erstellt</td><td>${p.created || '—'}</td></tr>
      <tr><td style="color:var(--text-secondary);padding:5px 0">Aktualisiert</td><td>${p.updated || '—'}</td></tr>
    </table>
    <div class="progress-container">
      <div style="display:flex;justify-content:space-between;font-size:0.85rem;margin-bottom:4px">
        <span>Fortschritt</span><span>${pct}%</span>
      </div>
      <div class="progress-bar"><div class="progress-fill" style="width:${pct}%"></div></div>
    </div>`;
  document.getElementById('modal').classList.add('show');
}

function closeModal() {
  document.getElementById('modal').classList.remove('show');
}

function setupTabs() {
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
      document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
      btn.classList.add('active');
      document.getElementById(btn.dataset.tab + '-view').classList.add('active');
    });
  });
}

document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });
document.getElementById('modal').addEventListener('click', e => { if (e.target === e.currentTarget) closeModal(); });

init();

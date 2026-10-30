// ── Dokumente-Ansicht ────────────────────────────────────
// Liste registrierter Markdown-Dokumente (nur Lesen). Backend: /api/docs/ (docs_api.py).
// Entfernen markiert nur in der Registry; Dateien werden nie verändert oder gelöscht.

const DOCS_API = '/api/docs';
const docsState = {
    items: [],
    removedCount: 0,
    showRemoved: false,
    search: '',
    inContent: false,
    contentHits: null,   // Map nr -> snippet, wenn Inhaltssuche aktiv
    project: '',
    sortKey: 'date',
    sortDir: 'desc',
    open: null,          // geöffnetes Dokument (Reader) oder null
    loaded: false,
    error: null,
};
let docsSearchTimer = null;

function dEsc(v) {
    return String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// Projekt-Schlüssel: gleicher Ordnername in unterschiedlichen Wurzeln bleibt unterscheidbar
function dPkey(it) { return (it.root || '') + '|' + it.project; }
function dPlabel(it) { return it.project + (it.root ? ' · ' + it.root : ''); }
function dRootBadge(it) {
    return it.root ? ` <span class="docs-root-badge" title="${dEsc(it.fullpath)}">${dEsc(it.root)}</span>` : '';
}

function dDate(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
    return m ? `${m[3]}.${m[2]}.${m[1]}` : (iso || '');
}

async function docsApi(path, opts) {
    let res;
    try {
        res = await fetch(DOCS_API + path, opts);
    } catch (e) {
        throw new Error('Der Dokumente-Dienst ist nicht erreichbar.');
    }
    let body = null;
    try { body = await res.json(); } catch (e) { /* leer */ }
    if (!res.ok) throw new Error((body && body.error) || `Fehler ${res.status}`);
    return body;
}

function docsPost(path, data) {
    return docsApi(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
    });
}

async function docsLoad() {
    try {
        const [list, rem] = await Promise.all([
            docsApi('/list?removed=' + (docsState.showRemoved ? '1' : '0')),
            docsApi('/list?removed=' + (docsState.showRemoved ? '0' : '1')),
        ]);
        docsState.items = list.items;
        docsState.removedCount = docsState.showRemoved ? list.items.length : rem.items.length;
        docsState.error = null;
    } catch (e) {
        docsState.error = e.message;
    }
    docsState.loaded = true;
}

async function renderDocsView() {
    if (docsState.open) {
        renderDocsReader();
        return;
    }
    await docsLoad();
    renderDocsList();
}

// ── Liste ────────────────────────────────────────────────

function docsFiltered() {
    const q = docsState.search.trim().toLowerCase();
    let rows = docsState.items.filter(it => {
        if (docsState.project && dPkey(it) !== docsState.project) return false;
        if (!q) return true;
        if (`${it.title} ${it.project} ${it.root || ''}`.toLowerCase().includes(q)) return true;
        return !!(docsState.inContent && docsState.contentHits && docsState.contentHits.has(it.nr));
    });
    const k = docsState.sortKey;
    const dir = docsState.sortDir === 'asc' ? 1 : -1;
    rows.sort((a, b) => {
        let r;
        if (k === 'nr') r = a.nr - b.nr;
        else r = String(k === 'project' ? dPlabel(a) : a[k]).localeCompare(String(k === 'project' ? dPlabel(b) : b[k]), 'de', { sensitivity: 'base', numeric: true });
        if (r === 0) r = a.nr - b.nr;
        return r * dir;
    });
    return rows;
}

function renderDocsList() {
    const root = document.getElementById('docs-root');
    if (!root) return;
    const s = docsState;

    if (s.error) {
        root.innerHTML = `<div class="docs-error">⚠️ ${dEsc(s.error)}
            <button class="docs-btn" id="docs-retry">Erneut versuchen</button></div>`;
        document.getElementById('docs-retry').onclick = renderDocsView;
        return;
    }

    const projMap = new Map(s.items.map(i => [dPkey(i), dPlabel(i)]));
    const projects = [...projMap.entries()].sort((a, b) => a[1].localeCompare(b[1], 'de'));
    if (s.project && !projMap.has(s.project)) s.project = '';
    const rows = docsFiltered();
    const arrow = key => key === s.sortKey ? (s.sortDir === 'asc' ? ' ▲' : ' ▼') : '';
    const th = (key, label, cls = '') =>
        `<th class="docs-sortable ${cls}" data-sort="${key}" title="Klicken zum Sortieren">${label}<span class="docs-arrow">${arrow(key)}</span></th>`;

    root.innerHTML = `
        <div class="docs-toolbar">
            <input type="search" id="docs-search" class="docs-input docs-search" placeholder="🔍 Suchen in Name und Projekt…" value="${dEsc(s.search)}" autocomplete="off">
            <label class="docs-check" title="Durchsucht zusätzlich den Text aller Dokumente"><input type="checkbox" id="docs-incontent" ${s.inContent ? 'checked' : ''}> auch im Inhalt suchen</label>
            <select id="docs-project" class="docs-input">
                <option value="">Alle Projekte</option>
                ${projects.map(([k, label]) => `<option value="${dEsc(k)}" ${k === s.project ? 'selected' : ''}>${dEsc(label)}</option>`).join('')}
            </select>
            <span class="docs-spacer"></span>
            <button class="docs-btn" id="docs-toggle-removed">${s.showRemoved ? '← Zurück zur Liste' : `🗑 Entfernte anzeigen (${s.removedCount})`}</button>
            ${s.showRemoved ? '' : '<button class="docs-btn docs-btn--primary" id="docs-add">➕ Dokument hinzufügen</button>'}
        </div>
        ${s.showRemoved ? '<div class="docs-banner">Entfernte Einträge. Die Dateien sind unverändert vorhanden; „Wiederherstellen“ holt den Eintrag zurück in die Liste.</div>' : ''}
        <div class="docs-count">${rows.length} von ${s.items.length} ${s.showRemoved ? 'entfernten ' : ''}Dokumenten</div>
        <div class="docs-table-wrap">
        <table class="docs-table">
            <thead><tr>
                ${th('nr', 'Nr', 'docs-col-nr')}${th('date', 'Datum', 'docs-col-date')}${th('project', 'Projekt', 'docs-col-project')}${th('title', 'Dokumentname')}
                <th class="docs-col-act"></th>
            </tr></thead>
            <tbody>
            ${rows.map(it => {
                const snip = s.inContent && s.contentHits && s.contentHits.get(it.nr);
                return `<tr class="docs-row ${it.exists === false ? 'docs-row--missing' : ''}" data-nr="${it.nr}" tabindex="0">
                    <td class="docs-col-nr">${it.nr}</td>
                    <td class="docs-col-date">${dDate(it.date)}</td>
                    <td class="docs-col-project">${dEsc(it.project)}${dRootBadge(it)}</td>
                    <td class="docs-col-title">${dEsc(it.title)}${it.exists === false ? ' <span class="docs-missing">(Datei fehlt)</span>' : ''}
                        ${snip ? `<div class="docs-snippet">…${dEsc(snip)}…</div>` : ''}</td>
                    <td class="docs-col-act">${s.showRemoved
                        ? `<button class="docs-btn docs-btn--small" data-restore="${it.nr}">Wiederherstellen</button>`
                        : `<button class="docs-btn docs-btn--small docs-btn--danger" data-remove="${it.nr}">Entfernen</button>`}</td>
                </tr>`;
            }).join('') || `<tr><td colspan="5" class="docs-empty">${s.items.length ? 'Keine Treffer. Suche oder Projektfilter ändern.' : (s.showRemoved ? 'Keine entfernten Dokumente.' : 'Noch keine Dokumente in der Liste. Mit „Dokument hinzufügen“ anfangen.')}</td></tr>`}
            </tbody>
        </table>
        </div>`;

    const $ = id => document.getElementById(id);
    const search = $('docs-search');
    search.addEventListener('input', () => {
        s.search = search.value;
        clearTimeout(docsSearchTimer);
        docsSearchTimer = setTimeout(async () => {
            await docsUpdateContentHits();
            const pos = search.selectionStart;
            renderDocsList();
            const again = $('docs-search');
            again.focus();
            again.setSelectionRange(pos, pos);
        }, 250);
    });
    $('docs-incontent').addEventListener('change', async e => {
        s.inContent = e.target.checked;
        await docsUpdateContentHits();
        renderDocsList();
    });
    $('docs-project').addEventListener('change', e => { s.project = e.target.value; renderDocsList(); });
    $('docs-toggle-removed').addEventListener('click', () => { s.showRemoved = !s.showRemoved; renderDocsView(); });
    $('docs-add')?.addEventListener('click', docsOpenAddDialog);

    root.querySelectorAll('th[data-sort]').forEach(h => h.addEventListener('click', () => {
        const key = h.dataset.sort;
        if (s.sortKey === key) s.sortDir = s.sortDir === 'asc' ? 'desc' : 'asc';
        else { s.sortKey = key; s.sortDir = (key === 'date' || key === 'nr') ? 'desc' : 'asc'; }
        renderDocsList();
    }));
    root.querySelectorAll('tr.docs-row').forEach(tr => {
        const open = () => docsOpen(Number(tr.dataset.nr));
        tr.addEventListener('click', open);
        tr.addEventListener('keydown', e => { if (e.key === 'Enter') open(); });
    });
    root.querySelectorAll('[data-remove]').forEach(b => b.addEventListener('click', e => {
        e.stopPropagation();
        docsRemove(Number(b.dataset.remove));
    }));
    root.querySelectorAll('[data-restore]').forEach(b => b.addEventListener('click', async e => {
        e.stopPropagation();
        try { await docsPost('/restore', { nr: Number(b.dataset.restore) }); } catch (err) { alert(err.message); }
        renderDocsView();
    }));
}

async function docsUpdateContentHits() {
    const q = docsState.search.trim();
    if (!docsState.inContent || q.length < 2) { docsState.contentHits = null; return; }
    try {
        const r = await docsApi('/search?q=' + encodeURIComponent(q));
        docsState.contentHits = new Map(r.hits.map(h => [h.nr, h.snippet]));
    } catch (e) {
        docsState.contentHits = null;
    }
}

// ── Dialoge ──────────────────────────────────────────────

function docsDialog(html, wide) {
    const ov = document.createElement('div');
    ov.className = 'docs-overlay';
    ov.innerHTML = `<div class="docs-dialog ${wide ? 'docs-dialog--wide' : ''}" role="dialog" aria-modal="true">${html}</div>`;
    document.body.appendChild(ov);
    const close = () => { ov.remove(); document.removeEventListener('keydown', onKey, true); };
    const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    document.addEventListener('keydown', onKey, true);
    ov.addEventListener('mousedown', e => { if (e.target === ov) close(); });
    return { el: ov.firstElementChild, close };
}

function docsRemove(nr) {
    const it = docsState.items.find(i => i.nr === nr);
    if (!it) return;
    const d = docsDialog(`
        <h3>Aus der Liste entfernen?</h3>
        <p><strong>${dEsc(it.title)}</strong><br><span class="docs-muted">Nr ${it.nr} · ${dEsc(it.project)}</span></p>
        <p>Die Datei selbst wird <strong>nicht gelöscht</strong>. Der Eintrag verschwindet nur aus der Liste und kann unter „Entfernte anzeigen“ wiederhergestellt werden.</p>
        <div class="docs-dialog__buttons">
            <button class="docs-btn" data-act="cancel">Abbrechen</button>
            <button class="docs-btn docs-btn--danger" data-act="ok">Aus Liste entfernen</button>
        </div>`);
    d.el.querySelector('[data-act=cancel]').onclick = d.close;
    d.el.querySelector('[data-act=ok]').onclick = async () => {
        try { await docsPost('/remove', { nr }); } catch (e) { alert(e.message); }
        d.close();
        renderDocsView();
    };
    d.el.querySelector('[data-act=cancel]').focus();
}

async function docsOpenAddDialog() {
    const d = docsDialog(`
        <h3>Dokument hinzufügen</h3>
        <p class="docs-muted">Markdown-Dateien aus den Projektordnern, die noch nicht in der Liste stehen. Nur zur Anzeige: Dateien werden nicht verändert.</p>
        <input type="search" class="docs-input docs-add-search" placeholder="🔍 Suchen nach Dateiname oder Projekt…" autocomplete="off">
        <div class="docs-cand-list"><div class="docs-empty">Lädt…</div></div>
        <div class="docs-add-form" hidden>
            <label>Name<input type="text" class="docs-input" data-f="title" maxlength="200"></label>
            <div class="docs-add-form__row">
                <label>Projekt<input type="text" class="docs-input" data-f="project" maxlength="80"></label>
                <label>Datum<input type="date" class="docs-input" data-f="date"></label>
            </div>
            <div class="docs-muted docs-add-path"></div>
        </div>
        <div class="docs-dialog__buttons">
            <button class="docs-btn" data-act="cancel">Abbrechen</button>
            <button class="docs-btn docs-btn--primary" data-act="ok" disabled>Hinzufügen</button>
        </div>`, true);
    const el = d.el;
    const listEl = el.querySelector('.docs-cand-list');
    const form = el.querySelector('.docs-add-form');
    const okBtn = el.querySelector('[data-act=ok]');
    const field = f => el.querySelector(`[data-f=${f}]`);
    let cands = [];
    let selected = null;

    const draw = () => {
        const q = el.querySelector('.docs-add-search').value.trim().toLowerCase();
        const shown = cands.filter(c => !q || `${c.relpath} ${c.title} ${c.project} ${c.root || ''}`.toLowerCase().includes(q));
        listEl.innerHTML = shown.map(c => `
            <div class="docs-cand ${selected && selected.path === c.path ? 'docs-cand--sel' : ''}" data-path="${dEsc(c.path)}" tabindex="0">
                <div class="docs-cand__title">${dEsc(c.title)}</div>
                <div class="docs-cand__meta">${c.root ? `<span class="docs-root-badge">${dEsc(c.root)}</span> ` : ''}${dEsc(c.relpath)} · ${dDate(c.date)}</div>
            </div>`).join('') || '<div class="docs-empty">Keine Dateien gefunden.</div>';
        listEl.querySelectorAll('.docs-cand').forEach(n => {
            const pick = () => {
                selected = cands.find(c => c.path === n.dataset.path);
                field('title').value = selected.title;
                field('project').value = selected.project;
                field('date').value = selected.date;
                el.querySelector('.docs-add-path').textContent = 'Datei: ' + (selected.root ? '(' + selected.root + ') ' : '') + selected.relpath;
                form.hidden = false;
                okBtn.disabled = false;
                draw();
            };
            n.addEventListener('click', pick);
            n.addEventListener('keydown', e => { if (e.key === 'Enter') pick(); });
        });
    };

    el.querySelector('.docs-add-search').addEventListener('input', draw);
    el.querySelector('[data-act=cancel]').onclick = d.close;
    okBtn.onclick = async () => {
        if (!selected) return;
        okBtn.disabled = true;
        try {
            await docsPost('/add', {
                path: selected.path,
                title: field('title').value.trim(),
                project: field('project').value.trim(),
                date: field('date').value,
            });
        } catch (e) {
            alert(e.message);
            okBtn.disabled = false;
            return;
        }
        d.close();
        renderDocsView();
    };
    el.querySelector('.docs-add-search').focus();
    try {
        cands = (await docsApi('/candidates')).items;
        draw();
    } catch (e) {
        listEl.innerHTML = `<div class="docs-error">⚠️ ${dEsc(e.message)}</div>`;
    }
}

// ── Leser ────────────────────────────────────────────────

async function docsOpen(nr) {
    const root = document.getElementById('docs-root');
    root.innerHTML = '<div class="docs-empty">Lädt…</div>';
    try {
        docsState.open = await docsApi('/doc/' + nr);
    } catch (e) {
        docsState.open = null;
        alert(e.message);
        renderDocsList();
        return;
    }
    renderDocsReader();
    window.scrollTo(0, 0);
}

function docsClose() {
    docsState.open = null;
    renderDocsView();
}

function renderDocsReader() {
    const root = document.getElementById('docs-root');
    const d = docsState.open;
    root.innerHTML = `
        <div class="docs-reader-bar">
            <button class="docs-btn docs-btn--primary" id="docs-back">← Zurück zur Liste</button>
            <span class="docs-readonly">🔒 Nur Lesen</span>
        </div>
        <div class="docs-reader-meta">
            <strong>Nr ${d.nr}</strong> · ${dDate(d.date)} · Projekt: ${dEsc(d.project)}${dRootBadge(d)} · Datei: <code>${dEsc(d.fullpath)}</code>
        </div>
        <article class="docs-article">${d.html}</article>
        <div class="docs-reader-bar docs-reader-bar--bottom">
            <button class="docs-btn" id="docs-back2">← Zurück zur Liste</button>
        </div>`;
    document.getElementById('docs-back').onclick = docsClose;
    document.getElementById('docs-back2').onclick = () => { docsClose(); window.scrollTo(0, 0); };
}

document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && docsState.open && !document.querySelector('.docs-overlay')) docsClose();
});

// Klick auf den Reiter „Dokumente“ führt immer zur Liste zurück
document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('.nav-btn[data-tab="docs"]');
    if (b && b.classList.contains('active') && docsState.open) docsClose();
});

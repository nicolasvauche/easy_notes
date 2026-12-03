// Easy Notes: the whole interface. Data lives in the browser (PouchDB / IndexedDB)
// and syncs with CouchDB on the PC whenever it can be reached.
import { NoteStore } from './store.js';
import { countByType, filterNotes, STATUS_ALL, STATUS_DONE, STATUS_OPEN, tagCounts } from './query.js';
import { MEETING, TODO, TYPES, typeInfo } from './types.js';
import { renderMarkdown } from './markdown.js';
import { startSync } from './sync.js';
import { e, formatDateTime, formatTime, plural } from './format.js';
import { VERSION } from './version.js';
import { compareVersions, releaseNotesHtml, releasesBetween } from './releases.js';
import { icon } from './icon.js';

const DRAFT_KEY = 'easy-notes:draft';

const db = new globalThis.PouchDB('easy_notes');
const store = new NoteStore(db);
const main = document.querySelector('#main');
const navCounts = document.querySelectorAll('[data-count]');
const syncButton = document.querySelector('#sync');

// Icons of the static page (navigation).
document.querySelectorAll('[data-icon]').forEach((el) => {
    el.innerHTML = icon(el.dataset.icon);
});

let notes = [];
let flash = null; // message shown at the top of the next rendered view
let writerWarning = null; // shown above the text of the write page, once
let orders = new Map(); // priority order of each category, chosen by drag and drop
let editorOpen = false; // an inline editor is open: do not re-render under the user's fingers
let dragging = false; // a card is being dragged: same

// ---------------------------------------------------------------- data

async function reload() {
    [notes, orders] = await Promise.all([store.allNotes(), store.allOrders()]);
    const counts = countByType(notes);
    navCounts.forEach((el) => {
        const count = counts[el.dataset.count] ?? 0;
        el.textContent = count || '';
        el.hidden = !count;
    });
}

const noteById = (id) => notes.find((n) => n._id === id);
const tasksOf = (meetingId) => notes.filter((n) => n.meetingId === meetingId).reverse();

function readDraft() {
    try {
        return localStorage.getItem(DRAFT_KEY) ?? '';
    } catch {
        return '';
    }
}

function writeDraft(text) {
    try {
        if (text) localStorage.setItem(DRAFT_KEY, text);
        else localStorage.removeItem(DRAFT_KEY);
    } catch {
        // Private mode: the draft is simply not kept.
    }
}

// ---------------------------------------------------------------- routing

function currentRoute() {
    const [path, query = ''] = location.hash.replace(/^#/, '').split('?');
    const parts = path.split('/').filter(Boolean);
    const params = new URLSearchParams(query);
    switch (parts[0]) {
        case 'notes':
            return { name: 'list', type: TYPES.some((t) => t.value === parts[1]) ? parts[1] : null, params };
        case 'note':
            return { name: 'note', id: decodeURIComponent(parts[1] ?? '') };
        default:
            return { name: 'write' };
    }
}

function listHash(type, params) {
    const query = params?.toString();
    return `#/notes${type ? `/${type}` : ''}${query ? `?${query}` : ''}`;
}

function render() {
    editorOpen = false;
    const route = currentRoute();
    document.querySelectorAll('.nav__link').forEach((link) => {
        const target = link.getAttribute('href');
        const active = route.name === 'write' ? target === '#/'
            : route.name === 'list' && target === listHash(route.type);
        link.classList.toggle('is-active', active);
    });

    const views = { write: renderWrite, list: renderList, note: renderNote };
    views[route.name](route);
}

/**
 * Every view is a fixed header (title, filters) above a body that scrolls on its own:
 * the page itself never scrolls, so the header always stays in view.
 */
function page(head, body) {
    return `<div class="page__head">${head}</div><div class="page__body" id="page-body">${body}</div>`;
}

function takeFlash() {
    const html = flash ? `<p class="flash" role="status">${e(flash)}</p>` : '';
    flash = null;
    return html;
}

// ---------------------------------------------------------------- write

function renderWrite() {
    main.innerHTML = page(`
        ${takeFlash()}
        <header class="page-head"><h1>Nouvelle session</h1></header>`, `
        <form class="writer" id="writer" novalidate>
            <p class="form-error" id="writer-error" hidden></p>
            <textarea class="writer__input" id="writer-text" rows="16" spellcheck="true" autocapitalize="sentences"
                aria-label="Texte de la session"
                placeholder="#r Point projet Alpha #alpha&#10;- Budget validé&#10;#t Envoyer le devis à Paul&#10;---&#10;#i Un mode sombre pour l'appli&#10;#p Appeler le garage vendredi&#10;#t Réserver la salle"></textarea>
            <div class="writer__bar">
                <ul class="writer__help" aria-label="Tags disponibles">
                    ${TYPES.map((t) => `<li><code>${t.shortcut}</code> ${e(t.label.toLowerCase())}</li>`).join('')}
                    <li><code>---</code> fin de réunion</li>
                </ul>
                <div class="writer__actions">
                    <button type="button" class="button button--ghost" id="writer-clear">Effacer</button>
                    <button type="submit" class="button button--primary">Enregistrer <span class="kbd-hint"><kbd>Ctrl</kbd>+<kbd>Entrée</kbd></span></button>
                </div>
            </div>
        </form>
        <details class="tips">
            <summary>Comment ça marche ?</summary>
            <ul>
                <li>Chaque ligne qui commence par un tag (<code>#r</code>, <code>#i</code>, <code>#p</code>, <code>#t</code>) démarre une nouvelle note. Le reste de la ligne en est le titre, les lignes suivantes le contenu.</li>
                <li>Ajoutez des tags libres sur la première ligne : <code>#r #alpha Point projet</code>.</li>
                <li>Dans une réunion, une ligne <code>#t</code> crée une tâche liée à la réunion, et la réunion continue.</li>
                <li>Une ligne <code>---</code> termine la réunion ; une autre note (<code>#i</code>, <code>#p</code>…) aussi.</li>
                <li>En dictée (micro du clavier), dites « à la ligne » puis « Réunion deux points », « Idée deux points », « Rappel deux points » ou « Tâche deux points » : ça marche comme les tags. « Fin de réunion » ou « tiret tiret tiret » remplace <code>---</code>, et « tiret » en début de ligne fait une puce.</li>
                <li>Tout est enregistré sur cet appareil, même sans réseau, puis synchronisé avec le PC dès que possible.</li>
            </ul>
        </details>
        <details class="version" id="version">
            <summary>${e(versionLabel())}</summary>
            <div class="version__notes" id="version-notes"><p class="muted">Chargement…</p></div>
        </details>`);

    main.querySelector('#version').addEventListener('toggle', showInstalledNotes, { once: true });

    const form = main.querySelector('#writer');
    const input = main.querySelector('#writer-text');
    const error = main.querySelector('#writer-error');
    input.value = readDraft();
    if (writerWarning) {
        error.textContent = writerWarning;
        error.hidden = false;
        writerWarning = null;
    }
    input.addEventListener('input', () => writeDraft(input.value));
    main.querySelector('#writer-clear').addEventListener('click', () => {
        if (input.value.trim() !== '' && !confirm('Effacer tout le texte de la session ?')) return;
        input.value = '';
        writeDraft('');
        error.hidden = true;
        input.focus();
    });
    input.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
            event.preventDefault();
            form.requestSubmit();
        }
    });
    form.addEventListener('submit', async (event) => {
        event.preventDefault();
        if (input.value.trim() === '') {
            error.textContent = 'Rien à enregistrer : écrivez au moins une note.';
            error.hidden = false;
            return;
        }
        try {
            const { notes: created, orphans } = await store.recordSession(input.value);
            // The tagged notes are saved; text outside any note stays here, to be tagged.
            writeDraft(orphans.join('\n'));
            flash = sessionSummary(created);
            if (orphans.length) {
                writerWarning = `${orphans.length > 1 ? 'Ces lignes n’appartiennent' : 'Cette ligne n’appartient'} à aucune note et n’${orphans.length > 1 ? 'ont' : 'a'} pas été enregistrée${orphans.length > 1 ? 's' : ''} : ajoutez un tag (#r, #i, #p, #t) ou un mot-clé dicté, puis enregistrez à nouveau.`;
            }
            await reload();
            renderWrite();
        } catch (failure) {
            error.textContent = failure.message;
            error.hidden = false;
        }
    });
    if (matchMedia('(pointer: fine)').matches) {
        input.focus();
        input.setSelectionRange(input.value.length, input.value.length);
    }
}

function sessionSummary(created) {
    const parts = TYPES
        .map((t) => [t, created.filter((n) => n.type === t.value).length])
        .filter(([, count]) => count)
        .map(([t, count]) => plural(count, t.label.toLowerCase()));
    return `${plural(created.length, 'note enregistrée', 'notes enregistrées')} : ${parts.join(', ')}.`;
}

// ---------------------------------------------------------------- lists & search

function renderList(route) {
    const { type, params } = route;
    const info = type ? typeInfo(type) : null;
    const status = params.get('statut') || STATUS_OPEN;

    main.innerHTML = page(`
        ${takeFlash()}
        <header class="page-head"><h1>${icon(info ? info.icon : 'search', 'page-head__icon')}${e(info ? info.plural : 'Recherche')}</h1></header>
        <form class="filters" id="filters" role="search">
            <label class="filters__search">
                ${icon('search')}
                <input type="search" name="q" value="${e(params.get('q'))}" autocomplete="off"
                       placeholder="Rechercher dans ${info ? `les ${e(info.plural.toLowerCase())}` : 'toutes les notes'}…" aria-label="Rechercher">
            </label>
            <select class="filters__tag" name="tag" aria-label="Tag"></select>
            <details class="filters__dates" ${params.get('du') || params.get('au') ? 'data-active' : ''}>
                <summary class="button">${icon('calendar')}<span>Dates</span>${icon('chevron-down', 'filters__chevron')}</summary>
                <div class="filters__popover">
                    <label>Du <input type="date" name="du" value="${e(params.get('du'))}"></label>
                    <label>au <input type="date" name="au" value="${e(params.get('au'))}"></label>
                </div>
            </details>
            ${type === TODO ? `
                <fieldset class="segmented" aria-label="Statut">
                    ${[[STATUS_OPEN, 'À faire'], [STATUS_DONE, 'Fait'], [STATUS_ALL, 'Tout']].map(([value, label]) => `
                        <label><input type="radio" name="statut" value="${value}" ${status === value ? 'checked' : ''}><span>${label}</span></label>`).join('')}
                </fieldset>` : ''}
            <a class="filters__reset" href="${listHash(type)}" title="Effacer les filtres" aria-label="Effacer les filtres" hidden>${icon('x')}</a>
        </form>`, '<div id="results"></div>');

    const form = main.querySelector('#filters');
    const dates = form.querySelector('.filters__dates');
    const reset = form.querySelector('.filters__reset');
    fillTagSelect(form.elements.tag, params.get('tag'));
    const showActive = () => {
        dates.toggleAttribute('data-active', Boolean(form.elements.du.value || form.elements.au.value));
        reset.hidden = ![...new FormData(form)].some(([key, value]) => key !== 'statut' && value);
    };
    showActive();

    let timer;
    const apply = () => {
        const next = new URLSearchParams();
        for (const [key, value] of new FormData(form)) {
            if (value) next.set(key, value);
        }
        history.replaceState(null, '', listHash(type, next));
        showActive();
        renderResults();
    };
    form.addEventListener('input', (event) => {
        clearTimeout(timer);
        timer = setTimeout(apply, event.target.type === 'search' ? 150 : 0);
    });
    form.addEventListener('submit', (event) => event.preventDefault());
    if (!type && matchMedia('(pointer: fine)').matches) form.elements.q.focus();

    renderResults();
}

function fillTagSelect(select, selected) {
    select.innerHTML = `<option value="">Tous les tags</option>${tagCounts(notes)
        .map(([tag, count]) => `<option value="${e(tag)}" ${tag === selected ? 'selected' : ''}>#${e(tag)} (${count})</option>`)
        .join('')}`;
}

function renderResults() {
    const container = main.querySelector('#results');
    const route = currentRoute();
    if (!container || route.name !== 'list') return;

    const { type, params } = route;
    const filter = {
        type,
        q: params.get('q') ?? '',
        tag: params.get('tag') ?? '',
        from: params.get('du') ?? '',
        to: params.get('au') ?? '',
        status: params.get('statut') ?? '',
    };
    const found = filterNotes(notes, filter, type ? orders.get(type) : []);
    // Priorities exist per category: the search across all notes has no handle.
    const draggable = Boolean(type) && found.length > 1;
    const active = filter.q.trim() || filter.tag || filter.from || filter.to;

    container.innerHTML = `
        <p class="results__count muted">${plural(found.length, 'note')}${active ? (found.length > 1 ? ' trouvées' : ' trouvée') : ''}</p>
        <div class="cards ${type === TODO ? 'cards--compact' : ''}">
            ${found.map((note) => card(note, { draggable })).join('') || `<p class="empty">${active
                ? 'Aucune note ne correspond à ces critères.'
                : 'Rien ici pour l\'instant. <a href="#/">Écrire une note</a>'}</p>`}
        </div>`;
}

// ---------------------------------------------------------------- single note

function renderNote({ id }) {
    const note = noteById(id);
    main.innerHTML = note
        ? page(`${takeFlash()}
           <header class="page-head"><a class="page-head__link" href="${listHash(note.type)}">${icon('arrow-left')}${e(typeInfo(note.type).plural)}</a></header>`,
           `<div class="cards">${card(note)}</div>`)
        : page('', `<p class="empty">Cette note n'existe plus. <a href="#/">Retour</a></p>`);
}

/** "Version 1.4.0 · 3 décembre 2026": lets you check a device is up to date. */
function versionLabel() {
    const label = VERSION.label ?? VERSION.id;
    const date = new Date(VERSION.date);
    if (Number.isNaN(date.getTime())) return `Version ${label}`;
    const day = date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
    // Between two releases, the time tells two work-in-progress versions apart.
    return `Version ${label} · ${day}${VERSION.dev ? ` à ${formatTime(VERSION.date)}` : ''}`;
}

/** Release notes, newest first. Served from the cache of a given version, or by the current one. */
async function loadReleaseNotes(cacheName) {
    try {
        const response = cacheName
            ? await (await caches.open(cacheName)).match('/changelog.json')
            : await fetch('/changelog.json');
        return response?.ok ? await response.json() : [];
    } catch {
        return [];
    }
}

/** Under "Version …" on the write page: what the installed version brought, and the ones before. */
async function showInstalledNotes() {
    const target = main.querySelector('#version-notes');
    const entries = (await loadReleaseNotes())
        .filter((entry) => compareVersions(entry.version, VERSION.label ?? '0.0.0') <= 0)
        .slice(0, 5);
    if (target) {
        target.innerHTML = entries.length
            ? releaseNotesHtml(entries, { headings: true })
            : '<p class="muted">Pas encore de notes de version.</p>';
    }
}

// ---------------------------------------------------------------- cards

function card(note, { draggable = false } = {}) {
    const info = typeInfo(note.type);
    const isTodo = note.type === TODO;
    const meeting = note.meetingId ? noteById(note.meetingId) : null;
    const tasks = note.type === MEETING ? tasksOf(note._id) : [];

    return `
        <article class="card card--${note.type} ${note.done ? 'is-done' : ''}" data-id="${e(note._id)}">
            <header class="card__head">
                ${draggable ? `<button type="button" class="card__drag" data-drag title="Glisser pour changer la priorité" aria-label="Déplacer">${icon('grip-vertical')}</button>` : ''}
                ${isTodo ? checkbox(note) : `<span class="card__type" title="${e(info.label)}">${icon(info.icon)}</span>`}
                <a class="card__title" href="#/note/${encodeURIComponent(note._id)}">${e(note.title)}</a>
                <button type="button" class="card__edit" data-edit="${e(note._id)}" title="Modifier" aria-label="Modifier">${icon('pencil')}</button>
            </header>
            <p class="card__meta">
                <time datetime="${e(note.createdAt)}">${formatDateTime(note.createdAt)}</time>
                ${meeting ? `<a href="#/note/${encodeURIComponent(meeting._id)}" class="card__meeting">${icon('users')}${e(meeting.title)}</a>` : ''}
                ${note.tags.map((tag) => `<a class="tag" href="${listHash(null, new URLSearchParams({ tag }))}">#${e(tag)}</a>`).join('')}
            </p>
            ${note.body || !isTodo ? `
                <div class="card__body markdown" data-edit-body="${e(note._id)}" title="Cliquer pour modifier">
                    ${note.body ? renderMarkdown(note.body) : '<p class="muted">Cliquer pour ajouter du contenu…</p>'}
                </div>` : ''}
            ${tasks.length ? `
                <section class="card__actions">
                    <h3>Tâches</h3>
                    ${tasks.map((task) => `
                        <div class="action ${task.done ? 'is-done' : ''}">
                            ${checkbox(task)}
                            <a href="#/note/${encodeURIComponent(task._id)}">${e(task.title)}</a>
                        </div>`).join('')}
                </section>` : ''}
        </article>`;
}

function checkbox(note) {
    return `<input type="checkbox" class="toggle__box" data-toggle="${e(note._id)}" ${note.done ? 'checked' : ''}
                   aria-label="${note.done ? 'Marquer comme à faire' : 'Marquer comme faite'}">`;
}

// ---------------------------------------------------------------- inline editor

function openEditor(id) {
    const note = noteById(id);
    const article = main.querySelector(`article.card[data-id="${CSS.escape(id)}"]`);
    if (!note || !article) return;
    editorOpen = true;

    const tasks = note.type === MEETING ? tasksOf(id) : [];
    const meeting = note.meetingId ? noteById(note.meetingId) : null;
    article.classList.add('card--editing');
    article.innerHTML = `
        <form class="edit" novalidate>
            <p class="form-error" hidden></p>
            <div class="edit__head">
                <label class="edit__row">Catégorie
                    <select name="type">${TYPES.map((t) => `<option value="${t.value}" ${t.value === note.type ? 'selected' : ''}>${e(t.label)}</option>`).join('')}</select>
                </label>
                <label class="edit__row">Titre <input type="text" name="title" value="${e(note.title)}" required></label>
            </div>
            ${tasks.length ? `<p class="muted edit__note">Si vous changez la catégorie, ${tasks.length > 1 ? `ses ${tasks.length} tâches resteront` : 'sa tâche restera'} dans la Todo, sans lien vers cette note.</p>` : ''}
            ${meeting ? `<p class="muted edit__note">Si vous changez la catégorie, le lien vers la réunion « ${e(meeting.title)} » sera retiré.</p>` : ''}
            <label class="edit__row">Tags <input type="text" name="tags" value="${e(note.tags.join(' '))}" placeholder="alpha client-x" autocapitalize="none"></label>
            <label class="edit__row">Contenu (Markdown) <textarea name="body" rows="10">${e(note.body)}</textarea></label>
            <div class="edit__bar">
                <button type="submit" class="button button--primary">Enregistrer</button>
                <button type="button" class="button" data-cancel>Annuler</button>
                <button type="button" class="button button--danger" data-delete>Supprimer</button>
                <span class="muted edit__hint kbd-hint"><kbd>Ctrl</kbd>+<kbd>Entrée</kbd> · <kbd>Échap</kbd></span>
            </div>
        </form>`;

    const form = article.querySelector('form');
    const error = form.querySelector('.form-error');
    const body = form.elements.body;
    body.focus();
    body.setSelectionRange(body.value.length, body.value.length);

    const close = async () => {
        await reload();
        render();
    };

    form.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
            event.preventDefault();
            form.requestSubmit();
        } else if (event.key === 'Escape') {
            event.preventDefault();
            close();
        }
    });
    form.querySelector('[data-cancel]').addEventListener('click', close);
    form.querySelector('[data-delete]').addEventListener('click', async () => {
        if (!confirm('Supprimer définitivement cette note ?')) return;
        await store.deleteNote(id);
        flash = 'Note supprimée.';
        if (currentRoute().name === 'note') location.hash = listHash(note.type);
        await close();
    });
    form.addEventListener('submit', async (event) => {
        event.preventDefault();
        const data = Object.fromEntries(new FormData(form));
        try {
            const saved = await store.updateNote(id, data);
            if (saved.type !== note.type) {
                flash = `« ${saved.title} » déplacée vers ${typeInfo(saved.type).plural}.`;
            }
            await close();
        } catch (failure) {
            error.textContent = failure.message;
            error.hidden = false;
        }
    });
}

// ---------------------------------------------------------------- events

main.addEventListener('change', async (event) => {
    const id = event.target.dataset?.toggle;
    if (!id) return;
    await store.toggleDone(id);
    await reload();
    // Keep the ticked task visible (and the scroll position) until the next navigation.
    event.target.closest('.card, .action')?.classList.toggle('is-done', event.target.checked);
});

main.addEventListener('click', (event) => {
    const edit = event.target.closest('[data-edit]');
    if (edit) {
        openEditor(edit.dataset.edit);
        return;
    }
    const body = event.target.closest('[data-edit-body]');
    if (body && !event.target.closest('a, input, label, summary') && !window.getSelection()?.toString()) {
        openEditor(body.dataset.editBody);
    }
});

window.addEventListener('hashchange', render);

// The dates popover closes when clicking elsewhere, or with Escape.
document.addEventListener('click', (event) => {
    document.querySelectorAll('.filters__dates[open]').forEach((details) => {
        if (!details.contains(event.target)) details.open = false;
    });
});
document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    document.querySelectorAll('.filters__dates[open]').forEach((details) => {
        details.open = false;
        details.querySelector('summary').focus();
    });
});

// Changes arriving from the other device.
let refreshTimer;
db.changes({ since: 'now', live: true }).on('change', () => {
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(async () => {
        await reload();
        const route = currentRoute();
        if (editorOpen || dragging || route.name === 'write') return; // never disturb typing or dragging
        if (route.name === 'list') {
            fillTagSelect(main.querySelector('#filters select[name="tag"]'), route.params.get('tag'));
            renderResults();
        } else {
            render();
        }
    }, 200);
});

// ---------------------------------------------------------------- drag and drop
// Pointer events rather than HTML drag and drop: the same code works with a mouse and a finger
// (iPhone Safari does not drag HTML elements). Only the handle starts a drag, so the rest of the
// card still scrolls the list and opens the editor. The new order is saved on release.

main.addEventListener('pointerdown', (event) => {
    const handle = event.target.closest('[data-drag]');
    if (!handle || event.button > 0 || dragging || editorOpen) return;
    event.preventDefault();
    startDrag(event, handle.closest('.card'));
});

function startDrag(event, cardEl) {
    const list = cardEl.parentElement;
    const scroller = main.querySelector('#page-body');
    const start = cardEl.getBoundingClientRect();
    const grabOffset = event.clientY - start.top;
    const placeholder = document.createElement('div');
    placeholder.className = 'card-placeholder';
    placeholder.style.height = `${start.height}px`;
    const originalNext = cardEl.nextElementSibling;

    dragging = true;
    cardEl.after(placeholder);
    // The card follows the pointer above the list while the placeholder shows where it will land.
    Object.assign(cardEl.style, { position: 'fixed', left: `${start.left}px`, top: `${start.top}px`, width: `${start.width}px` });
    cardEl.classList.add('is-dragging');
    document.body.classList.add('is-dragging');

    let pointerY = event.clientY;
    let frame = 0;

    function place() {
        cardEl.style.top = `${pointerY - grabOffset}px`;
        const others = [...list.querySelectorAll(':scope > .card:not(.is-dragging)')];
        const below = others.find((other) => {
            const box = other.getBoundingClientRect();
            return pointerY < box.top + box.height / 2;
        });
        if (below) {
            if (placeholder.nextElementSibling !== below) list.insertBefore(placeholder, below);
        } else if (list.lastElementChild !== placeholder) {
            list.append(placeholder);
        }
    }

    // Near the top or bottom edge, the list scrolls by itself.
    function autoScroll() {
        const box = scroller.getBoundingClientRect();
        const edge = 48;
        const speed = pointerY < box.top + edge ? -(box.top + edge - pointerY) / 3
            : pointerY > box.bottom - edge ? (pointerY - (box.bottom - edge)) / 3 : 0;
        if (speed) {
            scroller.scrollTop += speed;
            place();
        }
        frame = requestAnimationFrame(autoScroll);
    }
    frame = requestAnimationFrame(autoScroll);

    const onMove = (moveEvent) => {
        pointerY = moveEvent.clientY;
        place();
    };
    const onKey = (keyEvent) => {
        if (keyEvent.key === 'Escape') finish(false);
    };

    async function finish(save) {
        cancelAnimationFrame(frame);
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onCancel);
        window.removeEventListener('keydown', onKey);
        cardEl.removeAttribute('style');
        cardEl.classList.remove('is-dragging');
        document.body.classList.remove('is-dragging');

        if (save) {
            placeholder.replaceWith(cardEl);
        } else {
            placeholder.remove();
            list.insertBefore(cardEl, originalNext);
        }
        const moved = save && cardEl.nextElementSibling !== originalNext;
        if (moved) {
            const before = cardEl.nextElementSibling?.closest('.card')?.dataset.id ?? null;
            const after = cardEl.previousElementSibling?.closest('.card')?.dataset.id ?? null;
            try {
                await store.moveNote(cardEl.dataset.id, { before, after });
            } catch {
                flash = 'Le nouvel ordre n’a pas pu être enregistré : réessayez.';
            }
            await reload();
        }
        dragging = false;
        if (moved) flash ? render() : renderResults();
    }
    const onUp = () => finish(true);
    const onCancel = () => finish(false);

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('keydown', onKey);
}

// ---------------------------------------------------------------- sync status

const STATE_LABELS = {
    syncing: 'Synchronisation…',
    synced: 'Synchronisé',
    offline: 'PC injoignable',
};

const sync = startSync(db, `${location.origin}/db`, ({ state, pending, syncedAt }) => {
    syncButton.dataset.state = state;
    const detail = pending ? ` · ${pending} modif. en attente`
        : state === 'synced' && syncedAt ? ` · ${formatTime(syncedAt)}` : '';
    syncButton.querySelector('.sync__label').textContent = STATE_LABELS[state] + detail;
    syncButton.title = state === 'offline'
        ? 'Tout reste enregistré sur cet appareil et partira à la prochaine connexion au PC.'
        : 'Cliquer pour relancer la synchronisation';
});
syncButton.addEventListener('click', () => sync.restart());

// ---------------------------------------------------------------- start

// ---------------------------------------------------------------- updates
// A new version is downloaded in the background by the service worker, then waits.
// The banner lets the user switch now; otherwise it applies the next time the app is opened.

const updateBanner = document.querySelector('#update');
let updating = false;

/** Asks a waiting version for its number and cache (older versions do not answer). */
function aboutWorker(worker) {
    return new Promise((resolve) => {
        const channel = new MessageChannel();
        const timer = setTimeout(() => resolve(null), 1500);
        channel.port1.onmessage = (event) => {
            clearTimeout(timer);
            resolve(event.data);
        };
        worker.postMessage('about', [channel.port2]);
    });
}

async function offerUpdate(worker) {
    // No controller: first install, nothing to replace.
    if (!worker || !navigator.serviceWorker.controller) return;
    const about = await aboutWorker(worker);
    const notes = about
        ? releasesBetween(await loadReleaseNotes(about.cache), VERSION.label ?? '0.0.0', about.label)
        : [];
    document.querySelector('#update-text').textContent = about?.label
        ? `Version ${about.label} disponible.`
        : 'Nouvelle version disponible.';
    const details = document.querySelector('#update-notes');
    details.hidden = notes.length === 0;
    document.querySelector('#update-notes-body').innerHTML = releaseNotesHtml(notes);
    updateBanner.hidden = false;
    document.querySelector('#update-apply').onclick = () => {
        if (document.querySelector('.card--editing')
            && !confirm('Une modification de note est en cours et sera perdue. Mettre à jour quand même ?')) {
            return;
        }
        updateBanner.hidden = true;
        updating = true;
        worker.postMessage('skip-waiting');
    };
}

if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('controllerchange', () => {
        // The first install also changes controller: only reload when an update was accepted.
        if (updating) location.reload();
    });
    navigator.serviceWorker.register('/sw.js').then((registration) => {
        const watch = (worker) => worker?.addEventListener('statechange', () => {
            if (worker.state === 'installed') offerUpdate(worker);
        });
        if (registration.waiting) offerUpdate(registration.waiting);
        watch(registration.installing);
        registration.addEventListener('updatefound', () => watch(registration.installing));

        // iOS keeps the app alive in the background: look for a new version when it comes back.
        const check = () => registration.update().catch(() => {});
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible') check();
        });
        setInterval(check, 30 * 60 * 1000);
    }).catch(() => {});
}
// Ask the browser not to evict the notes when space runs low.
navigator.storage?.persist?.().catch(() => {});

await reload();
render();

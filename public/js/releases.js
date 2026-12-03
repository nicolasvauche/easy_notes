// Version numbers and release notes (public/changelog.json, written at each release).
import { e } from './format.js';

const SECTIONS = [
    ['breaking', 'Important'],
    ['features', 'Nouveautés'],
    ['fixes', 'Corrections'],
];

/** [1, 4, 0] from "1.4.0" or "1.4.0+dev". */
const parts = (label) => String(label).split('+')[0].split('.').map((n) => Number.parseInt(n, 10) || 0);

/** Negative, zero or positive, like a sort comparator. "+dev" is ignored. */
export function compareVersions(a, b) {
    const [x, y] = [parts(a), parts(b)];
    for (let i = 0; i < 3; i++) {
        if (x[i] !== y[i]) return (x[i] ?? 0) - (y[i] ?? 0);
    }
    return 0;
}

/** Releases newer than `from` and up to `to` included, newest first. */
export function releasesBetween(entries, from, to) {
    return entries
        .filter((entry) => compareVersions(entry.version, from) > 0 && compareVersions(entry.version, to) <= 0)
        .sort((a, b) => compareVersions(b.version, a.version));
}

export function formatReleaseDate(day) {
    return new Date(`${day}T12:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
}

/** Release notes as HTML; the version headings are left out when there is only one release. */
export function releaseNotesHtml(entries, { headings = entries.length > 1 } = {}) {
    return entries.map((entry) => {
        const sections = SECTIONS
            .filter(([key]) => entry[key]?.length)
            .map(([key, title]) => `
                <p class="notes__title">${title}</p>
                <ul class="notes__list">${entry[key].map((line) => `<li>${e(line)}</li>`).join('')}</ul>`)
            .join('') || '<p class="muted">Corrections internes.</p>';
        const heading = headings ? `<p class="notes__version">Version ${e(entry.version)} · ${e(formatReleaseDate(entry.date))}</p>` : '';
        return `<section class="notes">${heading}${sections}</section>`;
    }).join('');
}

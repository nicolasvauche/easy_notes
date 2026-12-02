// Filtering and searching notes in memory (a personal notebook stays small enough).
import { normalize, TODO } from './types.js';

export const STATUS_OPEN = 'a-faire';
export const STATUS_DONE = 'fait';
export const STATUS_ALL = 'tout';

/**
 * @param {object[]} notes
 * @param {{type?: string|null, q?: string, tag?: string, from?: string, to?: string, status?: string}} filter
 *        from/to are local dates "YYYY-MM-DD", inclusive
 */
export function filterNotes(notes, filter = {}) {
    const terms = normalize(filter.q ?? '').split(/\s+/).filter(Boolean);
    const tag = (filter.tag ?? '').toLowerCase();
    const from = filter.from ? localDayStart(filter.from) : null;
    const to = filter.to ? localDayStart(filter.to, 1) : null;
    const status = filter.status || STATUS_OPEN;

    const result = notes.filter((note) => {
        if (filter.type && note.type !== filter.type) return false;
        if (tag && !note.tags.includes(tag)) return false;
        const created = new Date(note.createdAt);
        if (from && created < from) return false;
        if (to && created >= to) return false;
        if (filter.type === TODO) {
            if (status === STATUS_OPEN && note.done) return false;
            if (status === STATUS_DONE && !note.done) return false;
        }
        if (terms.length) {
            const haystack = normalize(`${note.title}\n${note.body}\n${note.tags.join(' ')}`);
            if (!terms.every((t) => haystack.includes(t))) return false;
        }
        return true;
    });

    if (filter.type === TODO && status === STATUS_ALL) {
        // Open tasks first, each group newest first (input is already newest first).
        return [...result.filter((n) => !n.done), ...result.filter((n) => n.done)];
    }
    return result;
}

/** Every tag in use with its number of notes, most used first. */
export function tagCounts(notes) {
    const counts = new Map();
    for (const note of notes) {
        for (const tag of note.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

/** Number of notes per type; only open tasks for the todo list. */
export function countByType(notes) {
    const counts = {};
    for (const note of notes) {
        if (note.type === TODO && note.done) continue;
        counts[note.type] = (counts[note.type] ?? 0) + 1;
    }
    return counts;
}

function localDayStart(isoDate, addDays = 0) {
    const [y, m, d] = isoDate.split('-').map(Number);
    return new Date(y, m - 1, d + addDays);
}

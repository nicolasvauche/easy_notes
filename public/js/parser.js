// Splits the text of a writing session into notes.
//
// Rules:
//  - a line starting with a type tag (#r, #i, #p, #t or their long forms) starts a new note;
//    the rest of that line is its title, the following lines its body;
//  - other #words on that first line are free tags (#r #alpha Point projet);
//  - inside a meeting, a #t line becomes a task linked to the meeting, and the meeting goes on;
//  - a line made of "---" closes the current meeting (or note);
//  - text written before any type tag becomes an idea.
import { IDEA, MEETING, TODO, typeFromTag } from './types.js';

const TYPE_LINE = /^[ \t]*#(\p{L}+)(?=[ \t]|$)(.*)$/u;
const FREE_TAG = /(?<![\p{L}\p{N}_&#])#([\p{L}\p{N}][\p{L}\p{N}_-]*)/gu;
const SEPARATOR = /^[ \t]*-{3,}[ \t]*$/;

/**
 * @param {string} text
 * @param {Date} [now] used for the default meeting title
 * @returns {Array<{type: string, title: string, body: string, tags: string[], meetingIndex: number|null}>}
 */
export function parseSession(text, now = new Date()) {
    const drafts = [];
    let current = null; // index of the note receiving body lines
    let meeting = null; // index of the open meeting, if any

    for (const line of String(text).split(/\r\n|\r|\n/)) {
        if (SEPARATOR.test(line)) {
            current = meeting = null;
            continue;
        }

        const match = TYPE_LINE.exec(line);
        const type = match ? typeFromTag(match[1]) : null;

        if (type === null) {
            if (current === null) {
                if (line.trim() === '') {
                    continue;
                }
                // Untagged text before the first tag (or after "---"): keep it as an idea.
                drafts.push({ type: IDEA, title: '', tags: [], lines: [], meeting: null });
                current = drafts.length - 1;
            }
            drafts[current].lines.push(line);
            continue;
        }

        const { title, tags } = splitTitle(match[2]);

        if (type === TODO && meeting !== null) {
            drafts.push({ type, title, tags: unique([...drafts[meeting].tags, ...tags]), lines: [], meeting });
            current = meeting; // following lines go back to the meeting
            continue;
        }

        drafts.push({ type, title, tags, lines: [], meeting: null });
        current = drafts.length - 1;
        meeting = type === MEETING ? current : null;
    }

    return finalize(drafts, now);
}

function splitTitle(rest) {
    const tags = unique([...rest.matchAll(FREE_TAG)].map((m) => m[1].toLowerCase()));
    const title = rest.replace(FREE_TAG, '').replace(/[ \t]+/g, ' ').trim();
    return { title, tags };
}

function unique(values) {
    return [...new Set(values)];
}

function finalize(drafts, now) {
    const notes = [];
    const newIndex = new Map(); // draft index -> index in notes (drafts may be dropped)

    drafts.forEach((draft, i) => {
        let { title } = draft;
        const lines = [...draft.lines];

        // Drop blank lines around the body.
        while (lines.length && lines[0].trim() === '') lines.shift();
        while (lines.length && lines[lines.length - 1].trim() === '') lines.pop();

        // No title on the tag line: the first body line becomes the title.
        if (title === '' && lines.length) {
            title = lines.shift().replace(/^#+/, '').trim();
        }
        if (title === '') {
            if (draft.type !== MEETING) {
                return; // a lone tag with nothing to keep
            }
            title = `Réunion du ${now.toLocaleDateString('fr-FR')}`;
        }

        const meetingIndex = draft.meeting !== null ? (newIndex.get(draft.meeting) ?? null) : null;
        notes.push({ type: draft.type, title: title.slice(0, 255), body: lines.join('\n'), tags: draft.tags, meetingIndex });
        newIndex.set(i, notes.length - 1);
    });

    return notes;
}

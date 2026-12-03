// Splits the text of a writing session into notes.
//
// Rules:
//  - a line starting with a type tag (#r, #i, #p, #t or their long forms) starts a new note;
//    the rest of that line is its title, the following lines its body;
//  - other #words on that first line are free tags (#r #alpha Point projet);
//  - inside a meeting, a #t line becomes a task linked to the meeting, and the meeting goes on;
//  - a line made of "---" closes the current meeting (or note);
//  - for voice dictation, "Réunion : titre", "Idée : …", "Rappel : …", "Tâche : …" at the start of
//    a line work like the tags, and a line "Fin de réunion" like "---";
//  - text outside any note (before the first tag, or after "---") belongs to no note: it is
//    reported in "orphans", and the session is refused rather than guessing a category.
import { MEETING, TODO, normalize, typeFromSpoken, typeFromTag } from './types.js';

const TYPE_LINE = /^[ \t]*#(\p{L}+)(?=[ \t]|$)(.*)$/u;
const FREE_TAG = /(?<![\p{L}\p{N}_&#])#([\p{L}\p{N}][\p{L}\p{N}_-]*)/gu;
// "---", but also what dictation and smart punctuation type instead: "–––" (en dashes, from
// "tiret tiret tiret"), "—-" (iOS turns "--" into an em dash), with or without spaces between.
const DASHES = /^[-‐-―−]+$/;

function isSeparator(line) {
    const dashes = line.replace(/[\s  ]+/g, '');
    return DASHES.test(dashes) && (dashes.length >= 3 || /[—―]/.test(dashes) && dashes.length >= 2);
}

// A dictated bullet: "–idée" or "-idée" (no space after the dash), or "– idée" (en dash, which
// Markdown does not read as a bullet).
const DICTATED_BULLET = /^([ \t]*)(?:-(?=[^\s-])|[‐‑–—−][ \t  ]*(?=\S))/;

/**
 * Turns what voice dictation types into Markdown: dashes at the start of a line become "- " bullets.
 * Code blocks (```) are left as they are.
 */
export function dictationToMarkdown(text) {
    let inCode = false;
    return String(text).split(/\r\n|\r|\n/).map((line) => {
        if (/^[ \t]*```/.test(line)) inCode = !inCode;
        if (inCode || isSeparator(line)) return line;
        return line.replace(DICTATED_BULLET, '$1- ');
    }).join('\n');
}
// "Réunion : titre". French typography (and iOS dictation) puts a space, often a no-break one,
// before the colon.
const SPOKEN_LINE = /^[ \t]*(\p{L}[\p{L}' -]{0,20}?)[ \t  ]*:[ \t  ]*(.*)$/u;
const SPOKEN_END = /^fin de (la )?reunion[ .!]*$/;

/** A dictated title: no final full stop, first letter in capitals. */
function spokenTitle(text) {
    const title = text.trim().replace(/\.$/, '').trim();
    return title.charAt(0).toUpperCase() + title.slice(1);
}

/** Type and rest of a line that starts a note, written ("#r …") or dictated ("Réunion : …"). */
function readTypeLine(line) {
    const tagged = TYPE_LINE.exec(line);
    if (tagged) {
        const type = typeFromTag(tagged[1]);
        return type ? { type, rest: tagged[2] } : null;
    }
    const spoken = SPOKEN_LINE.exec(line);
    if (spoken) {
        const type = typeFromSpoken(spoken[1]);
        return type ? { type, rest: spokenTitle(spoken[2]) } : null;
    }
    return null;
}

/**
 * Notes of a session, and the lines that belong to no note.
 * @param {string} text
 * @param {Date} [now] used for the default meeting title
 * @returns {{notes: Array<{type: string, title: string, body: string, tags: string[], meetingIndex: number|null}>, orphans: string[]}}
 */
export function analyzeSession(text, now = new Date()) {
    const drafts = [];
    const orphans = []; // text outside any note
    let current = null; // index of the note receiving body lines
    let meeting = null; // index of the open meeting, if any

    for (const line of String(text).split(/\r\n|\r|\n/)) {
        if (isSeparator(line) || SPOKEN_END.test(normalize(line).trim())) {
            current = meeting = null;
            continue;
        }

        const match = readTypeLine(line);
        const type = match?.type ?? null;

        if (type === null) {
            if (current !== null) {
                drafts[current].lines.push(line);
            } else if (line.trim() !== '') {
                // Before the first tag, or after "---": no category to put it in.
                orphans.push(line.trim());
            }
            continue;
        }

        const { title, tags } = splitTitle(match.rest);

        if (type === TODO && meeting !== null) {
            drafts.push({ type, title, tags: unique([...drafts[meeting].tags, ...tags]), lines: [], meeting });
            current = meeting; // following lines go back to the meeting
            continue;
        }

        drafts.push({ type, title, tags, lines: [], meeting: null });
        current = drafts.length - 1;
        meeting = type === MEETING ? current : null;
    }

    return { notes: finalize(drafts, now), orphans };
}

/** Notes of a session; text outside any note is left out (see analyzeSession). */
export function parseSession(text, now = new Date()) {
    return analyzeSession(text, now).notes;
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
        notes.push({ type: draft.type, title: title.slice(0, 255), body: dictationToMarkdown(lines.join('\n')), tags: draft.tags, meetingIndex });
        newIndex.set(i, notes.length - 1);
    });

    return notes;
}

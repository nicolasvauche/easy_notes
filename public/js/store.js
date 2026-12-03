// Notes and writing sessions stored in a PouchDB database (IndexedDB in the browser).
// Works without any network: syncing is handled separately (see sync.js).
//
// Documents:
//   note:<uuid>    { kind: 'note', type, title, body, tags, done, doneAt, meetingId, sessionId, createdAt, updatedAt }
//   session:<uuid> { kind: 'session', rawText, noteIds, createdAt, updatedAt }
//   order:<type>   { kind: 'order', type, ids, updatedAt } priority order chosen by drag and drop.
//                  Kept apart from the notes: moving a note never touches its content, so a
//                  reorder can never override an edit of that note made on another device.
// Deleting keeps a tombstone ({ _deleted: true, updatedAt }) so the deletion syncs too.
import { analyzeSession, dictationToMarkdown } from './parser.js';
import { MEETING, TODO } from './types.js';
import { moveInOrder, sortByOrder } from './query.js';

const now = () => new Date().toISOString();
const uuid = () => globalThis.crypto.randomUUID();

export function cleanTags(tags) {
    const list = Array.isArray(tags) ? tags : String(tags ?? '').split(/[\s,]+/);
    return [...new Set(list.map((t) => t.trim().replace(/^#+/, '').toLowerCase()).filter(Boolean))];
}

export class NoteStore {
    /** @param {PouchDB.Database} db */
    constructor(db) {
        this.db = db;
    }

    /**
     * Parses a writing session and saves it with its notes, atomically from the user's point of view.
     * @returns {Promise<{session: object, notes: object[]}>}
     */
    async recordSession(rawText, date = new Date()) {
        const createdAt = date.toISOString();
        const sessionId = `session:${uuid()}`;
        const { notes: parsed, orphans } = analyzeSession(rawText, date);
        // Nothing is saved, so the text stays in the editor to be fixed.
        const hint = 'Commencez la ligne par #r, #i, #p ou #t, ou dictez « Idée : … ».';
        if (orphans.length) {
            const line = orphans[0].length > 60 ? `${orphans[0].slice(0, 60)}…` : orphans[0];
            throw new Error(`Ce texte n'appartient à aucune note : « ${line} ». ${hint}`);
        }
        if (parsed.length === 0) {
            throw new Error(`Aucune note reconnue. ${hint}`);
        }

        const notes = parsed.map((p, position) => ({
            _id: `note:${uuid()}`,
            kind: 'note',
            position, // order within the session (notes of a session share createdAt)
            type: p.type,
            title: p.title,
            body: p.body,
            tags: p.tags,
            done: false,
            doneAt: null,
            meetingId: null,
            sessionId,
            createdAt,
            updatedAt: createdAt,
        }));
        parsed.forEach((p, i) => {
            if (p.meetingIndex !== null) {
                notes[i].meetingId = notes[p.meetingIndex]._id;
            }
        });

        const session = {
            _id: sessionId,
            kind: 'session',
            rawText,
            noteIds: notes.map((n) => n._id),
            createdAt,
            updatedAt: createdAt,
        };

        await this.#bulk([session, ...notes]);
        return { session, notes };
    }

    /** @returns {Promise<object[]>} live notes, newest first (last written first within a session) */
    async allNotes() {
        return this.#allOf('note:');
    }

    /** @returns {Promise<object[]>} sessions, newest first */
    async allSessions() {
        return this.#allOf('session:');
    }

    /** @returns {Promise<Map<string, string[]>>} priority order of each category */
    async allOrders() {
        const result = await this.db.allDocs({ include_docs: true, startkey: 'order:', endkey: 'order:￰' });
        return new Map(result.rows.map((row) => [row.doc.type, row.doc.ids ?? []]));
    }

    /**
     * Moves a note in the priority order of its category.
     * @param {{before?: string|null, after?: string|null}} target note now right below it, or right above
     * @returns {Promise<string[]>} the new order
     */
    async moveNote(id, target) {
        const note = await this.db.get(id);
        const orderId = `order:${note.type}`;
        const current = await this.db.get(orderId).catch(() => ({ _id: orderId, kind: 'order', type: note.type, ids: [] }));
        const sameType = (await this.allNotes()).filter((n) => n.type === note.type);
        // Rebuilt from the notes that exist now: deleted or moved notes drop out of the list.
        const full = sortByOrder(sameType, current.ids).map((n) => n._id);
        const ids = moveInOrder(full, id, target);
        await this.db.put({ ...current, ids, updatedAt: now() });
        return ids;
    }

    async getNote(id) {
        try {
            return await this.db.get(id);
        } catch (error) {
            if (error.status === 404) return null;
            throw error;
        }
    }

    /**
     * Updates title, body, tags, type or done state.
     * Changing the category drops links that only made sense for the old one:
     * a former meeting releases its tasks, a former task leaves its meeting and is no longer done.
     */
    async updateNote(id, changes) {
        const note = await this.db.get(id);
        const stamp = now();
        const updated = { ...note, updatedAt: stamp };
        const extra = [];

        if ('title' in changes) updated.title = String(changes.title).trim();
        if ('body' in changes) updated.body = dictationToMarkdown(String(changes.body ?? '')).replace(/^[\r\n]+|[\r\n]+$/g, '');
        if ('tags' in changes) updated.tags = cleanTags(changes.tags);
        if ('done' in changes) {
            updated.done = Boolean(changes.done);
            updated.doneAt = updated.done ? stamp : null;
        }

        if ('type' in changes && changes.type !== note.type) {
            if (note.type === MEETING) {
                for (const task of await this.tasksOf(id)) {
                    extra.push({ ...task, meetingId: null, updatedAt: stamp });
                }
            }
            if (note.type === TODO) {
                updated.meetingId = null;
                updated.done = false;
                updated.doneAt = null;
            }
            updated.type = changes.type;
        }

        if (updated.title === '') {
            throw new Error('Le titre ne peut pas être vide.');
        }

        await this.#bulk([updated, ...extra]);
        return updated;
    }

    async toggleDone(id) {
        const note = await this.db.get(id);
        return this.updateNote(id, { done: !note.done });
    }

    /** Deletes a note; a deleted meeting releases its tasks. */
    async deleteNote(id) {
        const note = await this.db.get(id);
        const stamp = now();
        const docs = [{ _id: note._id, _rev: note._rev, _deleted: true, kind: 'note', updatedAt: stamp }];
        if (note.type === MEETING) {
            for (const task of await this.tasksOf(id)) {
                docs.push({ ...task, meetingId: null, updatedAt: stamp });
            }
        }
        await this.#bulk(docs);
    }

    async tasksOf(meetingId) {
        return (await this.allNotes()).filter((n) => n.meetingId === meetingId);
    }

    async #allOf(prefix) {
        const result = await this.db.allDocs({ include_docs: true, startkey: prefix, endkey: `${prefix}￰` });
        return result.rows
            .map((row) => row.doc)
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt)
                || (b.position ?? 0) - (a.position ?? 0)
                || a._id.localeCompare(b._id));
    }

    async #bulk(docs) {
        const results = await this.db.bulkDocs(docs);
        const failed = results.find((r) => r.error);
        if (failed) {
            throw new Error(`Enregistrement impossible (${failed.name ?? failed.error}) : réessayez.`);
        }
        return results;
    }
}

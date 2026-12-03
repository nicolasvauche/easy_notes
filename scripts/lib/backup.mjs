// Backup and restore of the notes database.
// Works with any object offering the PouchDB methods used here (allDocs, bulkDocs):
// the real CouchDB through httpDb() below, or an in-memory PouchDB in the tests.

export const BACKUP_FORMAT = 1;

/** Every live document of the database, in a self-describing JSON object. */
export async function createBackup(db, now = new Date()) {
    const { rows } = await db.allDocs({ include_docs: true });
    const docs = rows.map((row) => row.doc).filter((doc) => !doc._id.startsWith('_design/'));
    return {
        app: 'easy-notes',
        format: BACKUP_FORMAT,
        createdAt: now.toISOString(),
        count: docs.length,
        notes: docs.filter((doc) => doc.kind === 'note').length,
        docs,
    };
}

/** Throws unless the object is a complete Easy Notes backup. */
export function checkBackup(backup) {
    if (backup?.app !== 'easy-notes' || !Array.isArray(backup.docs)) {
        throw new Error("Ce fichier n'est pas une sauvegarde Easy Notes.");
    }
    if (backup.format !== BACKUP_FORMAT) {
        throw new Error(`Format de sauvegarde inconnu : ${backup.format}.`);
    }
    if (backup.docs.length !== backup.count) {
        throw new Error(`Sauvegarde incomplète : ${backup.docs.length} documents au lieu de ${backup.count}.`);
    }
    return backup;
}

/** Same note, whatever its revision and modification date (a restore moves the date). */
function sameContent(a, b) {
    const strip = ({ _rev, _conflicts, updatedAt, ...rest }) => rest;
    return JSON.stringify(strip(a)) === JSON.stringify(strip(b));
}

/**
 * Decides what a restore would do, document by document, without writing anything.
 * - missing: never existed in the database (or was purged) → recreated
 * - deleted: deleted since the backup → brought back
 * - changed: modified since the backup → kept as is, unless overwrite is set
 * - same: identical → nothing to do
 * Documents created after the backup are never touched.
 */
export async function planRestore(db, backup, { overwrite = false } = {}) {
    checkBackup(backup);
    const ids = backup.docs.map((doc) => doc._id);
    const { rows } = ids.length ? await db.allDocs({ keys: ids, include_docs: true }) : { rows: [] };
    const current = new Map(rows.map((row) => [row.key, row]));

    const plan = { missing: [], deleted: [], changed: [], same: [] };
    for (const doc of backup.docs) {
        const row = current.get(doc._id);
        if (!row || row.error) {
            plan.missing.push({ doc, rev: undefined });
        } else if (row.value?.deleted) {
            // No revision: CouchDB brings a deleted document back only when written without one
            // (giving the deletion's revision is refused as a conflict).
            plan.deleted.push({ doc, rev: undefined });
        } else if (sameContent(row.doc, doc)) {
            plan.same.push({ doc, rev: row.value.rev });
        } else {
            plan.changed.push({ doc, rev: row.value.rev });
        }
    }
    plan.toWrite = [...plan.missing, ...plan.deleted, ...(overwrite ? plan.changed : [])];
    return plan;
}

/** Writes the documents chosen by planRestore(). Returns the number written. */
export async function applyRestore(db, plan, now = new Date()) {
    const stamp = now.toISOString();
    const docs = plan.toWrite.map(({ doc, rev }) => {
        const { _rev, _conflicts, ...content } = doc;
        const restored = rev ? { ...content, _rev: rev } : content;
        // The restored version must win over any older edit still waiting on a device.
        if ('updatedAt' in restored) restored.updatedAt = stamp;
        return restored;
    });
    if (!docs.length) return 0;
    const results = await db.bulkDocs(docs);
    const failed = results.filter((result) => result.error);
    if (failed.length) {
        throw new Error(`${failed.length} document(s) non restauré(s) : ${failed.map((f) => `${f.id} (${f.reason ?? f.error})`).join(', ')}`);
    }
    return docs.length;
}

/** Minimal CouchDB client over HTTP, with the same method shapes as PouchDB. */
export function httpDb(url) {
    const parsed = new URL(url);
    const headers = { 'Content-Type': 'application/json', Accept: 'application/json' };
    // fetch() refuses credentials inside the URL: move them to a header.
    if (parsed.username) {
        const user = decodeURIComponent(parsed.username);
        const password = decodeURIComponent(parsed.password);
        headers.Authorization = `Basic ${Buffer.from(`${user}:${password}`).toString('base64')}`;
        parsed.username = '';
        parsed.password = '';
    }
    const base = parsed.href.replace(/\/$/, '');

    async function call(path, init = {}) {
        let response;
        try {
            response = await fetch(base + path, { ...init, headers });
        } catch (error) {
            throw new Error(`Base injoignable (${base}) : ${error.cause?.code ?? error.message}. Docker est-il démarré ?`);
        }
        const body = await response.json().catch(() => ({}));
        if (!response.ok) {
            throw new Error(`Erreur ${response.status} sur ${path || '/'} : ${body.reason ?? body.error ?? response.statusText}`);
        }
        return body;
    }

    return {
        url: base,
        info: () => call(''),
        allDocs(options = {}) {
            const query = options.include_docs ? '?include_docs=true' : '';
            return options.keys
                ? call(`/_all_docs${query}`, { method: 'POST', body: JSON.stringify({ keys: options.keys }) })
                : call(`/_all_docs${query}`);
        },
        bulkDocs: (docs) => call('/_bulk_docs', { method: 'POST', body: JSON.stringify({ docs }) }),
    };
}

// "Most recent change wins" conflict resolution.
//
// When the same document was changed on two devices between syncs, CouchDB keeps both
// versions and picks a winner by revision number, not by date. This module looks at every
// document changed since the last check and, when it has several versions, keeps the one with
// the latest `updatedAt` (a deletion counts too) and removes the others. The result is the same
// on every device, so devices that resolve the same conflict at the same time still agree.

const CHECKPOINT = '_local/conflicts-checkpoint';

/** Picks the version to keep among all leaf revisions of a document. */
export function pickWinner(revisions) {
    return [...revisions].sort((a, b) => {
        const byDate = (b.updatedAt ?? '').localeCompare(a.updatedAt ?? '');
        return byDate || compareRevs(b._rev, a._rev);
    })[0];
}

function compareRevs(a, b) {
    const [na, ha] = a.split('-');
    const [nb, hb] = b.split('-');
    return Number(na) - Number(nb) || ha.localeCompare(hb);
}

/**
 * Resolves conflicts on documents changed since the last call.
 * @returns {Promise<number>} number of documents that had a conflict
 */
export async function resolveConflicts(db) {
    const checkpoint = await db.get(CHECKPOINT).catch(() => ({ _id: CHECKPOINT, seq: 0 }));
    const changes = await db.changes({ since: checkpoint.seq, style: 'all_docs' });
    let resolved = 0;

    for (const change of changes.results) {
        if (change.changes.length < 2 || change.id.startsWith('_')) continue;
        if (await resolveDocument(db, change.id)) resolved++;
    }

    await db.put({ ...checkpoint, seq: changes.last_seq });
    return resolved;
}

async function resolveDocument(db, id) {
    const leaves = (await db.get(id, { open_revs: 'all' })).filter((leaf) => leaf.ok).map((leaf) => leaf.ok);
    const alive = leaves.filter((doc) => !doc._deleted);
    if (leaves.length < 2 || alive.length === 0) return false;

    const winner = pickWinner(leaves);
    if (!winner._deleted && alive.length === 1) {
        // The most recent version is the only live one (older deletions lost): nothing to do.
        return false;
    }
    const current = await db.get(id); // the version CouchDB currently shows
    const docs = [];

    if (winner._deleted) {
        // The deletion is the most recent change: delete every live version.
        for (const doc of alive) {
            docs.push({ _id: id, _rev: doc._rev, _deleted: true, kind: doc.kind, updatedAt: winner.updatedAt });
        }
    } else {
        if (winner._rev !== current._rev) {
            const { _rev, _conflicts, ...content } = winner;
            docs.push({ ...content, _rev: current._rev });
        }
        for (const doc of alive) {
            if (doc._rev !== current._rev) {
                // A discarded version, not a user deletion: no updatedAt, so it can never win later.
                docs.push({ _id: id, _rev: doc._rev, _deleted: true, kind: doc.kind, discarded: true });
            }
        }
    }

    if (docs.length) await db.bulkDocs(docs);
    return true;
}

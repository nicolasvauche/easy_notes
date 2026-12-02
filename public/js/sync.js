// Keeps the local database in sync with CouchDB on the PC whenever it can be reached.
// Without network the app keeps working; changes wait here and leave at the next connection.
// iOS does not sync in the background: syncing restarts when the app comes back to the foreground.
//
// Live replication does the actual work, but its events are not trusted for the status shown to
// the user: PouchDB reports "paused" without error even when a push failed while retrying.
// A change only counts as sent once a one-shot push to the server has completed successfully.
import { resolveConflicts } from './conflicts.js';

const SYNCED_SEQ_KEY = 'easy-notes:synced-seq';
const SYNCED_AT_KEY = 'easy-notes:synced-at';
const CHECK_EVERY_MS = 15000;

function readStorage(key) {
    try {
        return localStorage.getItem(key);
    } catch {
        return null;
    }
}

function writeStorage(key, value) {
    try {
        localStorage.setItem(key, value);
    } catch {
        // Storage unavailable: the pending count is just less precise.
    }
}

/**
 * @param {PouchDB.Database} db local database
 * @param {string} remoteUrl CouchDB database URL (proxied by Caddy at /db)
 * @param {(status: {state: 'syncing'|'synced'|'offline', pending: number, syncedAt: string|null}) => void} onStatus
 */
export function startSync(db, remoteUrl, onStatus) {
    const remote = new globalThis.PouchDB(remoteUrl, { skip_setup: true });
    let live = null;
    let reachable = true;
    let checking = null;

    /** Local changes made since the last confirmed push. */
    async function pendingCount() {
        // Stored as JSON: local sequences are numbers, and "12" as a string would match nothing.
        let since = 0;
        try {
            since = JSON.parse(readStorage(SYNCED_SEQ_KEY)) ?? 0;
        } catch {
            since = 0;
        }
        const changes = await db.changes({ since, limit: 500 });
        return changes.results.length;
    }

    async function refresh() {
        const pending = await pendingCount().catch(() => 0);
        const state = !reachable ? 'offline' : pending > 0 ? 'syncing' : 'synced';
        onStatus({ state, pending, syncedAt: readStorage(SYNCED_AT_KEY) });
    }

    /** Pushes everything once; only a completed push proves that the changes reached the PC. */
    function check() {
        checking ??= (async () => {
            const wasReachable = reachable;
            try {
                await resolveConflicts(db);
                const { update_seq: seq } = await db.info();
                const result = await db.replicate.to(remote, { batch_size: 100 });
                if (result.ok === false || result.status === 'aborting') {
                    throw new Error('push incomplete');
                }
                reachable = true;
                writeStorage(SYNCED_SEQ_KEY, JSON.stringify(seq));
                writeStorage(SYNCED_AT_KEY, new Date().toISOString());
            } catch {
                reachable = false;
            } finally {
                checking = null;
            }
            if (reachable && !wasReachable) startLive();
            await refresh();
        })();
        return checking;
    }

    function startLive() {
        live?.cancel();
        live = db.sync(remote, { live: true, retry: true, batch_size: 100 })
            .on('paused', () => check())
            .on('error', () => check());
    }

    window.addEventListener('online', check);
    window.addEventListener('offline', () => {
        reachable = false;
        refresh();
    });
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
            startLive();
            check();
        }
    });
    setInterval(() => {
        if (document.visibilityState === 'visible') check();
    }, CHECK_EVERY_MS);

    // A local edit: show it as waiting at once, then confirm it left.
    let editTimer;
    db.changes({ since: 'now', live: true }).on('change', () => {
        refresh();
        clearTimeout(editTimer);
        editTimer = setTimeout(check, 1500);
    });

    startLive();
    check();
    return {
        restart() {
            startLive();
            check();
        },
    };
}

// Backup files on disk: naming, writing with verification, rotation, log.
import { appendFileSync, mkdirSync, readdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkBackup, createBackup } from './backup.mjs';

const PREFIX = 'easy-notes_';
const pad = (n) => String(n).padStart(2, '0');

/** Local date as 2026-12-03, used to recognise today's backups. */
export const localDay = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

export function backupFileName(date, label = '') {
    const time = `${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
    const suffix = label ? `_${label.replace(/[^\p{L}\p{N}-]+/gu, '-')}` : '';
    return `${PREFIX}${localDay(date)}_${time}${suffix}.json`;
}

/** Backup files of the folder, newest first. */
export function listBackups(dir) {
    let names;
    try {
        names = readdirSync(dir);
    } catch {
        return [];
    }
    return names
        .filter((name) => name.startsWith(PREFIX) && name.endsWith('.json'))
        .sort()
        .reverse()
        .map((name) => ({ name, path: join(dir, name), day: name.slice(PREFIX.length, PREFIX.length + 10) }));
}

export function log(dir, message) {
    try {
        mkdirSync(dir, { recursive: true });
        appendFileSync(join(dir, 'sauvegardes.log'), `${new Date().toISOString()} ${message}\n`);
    } catch {
        // The log is a convenience: never fail a backup because of it.
    }
}

/** Reads the database, writes the file, then reads it back to prove it is complete. */
export async function writeBackupFile(db, dir, { label = '', now = new Date() } = {}) {
    const backup = await createBackup(db, now);
    mkdirSync(dir, { recursive: true });
    const path = join(dir, backupFileName(now, label));
    // Write next to the target first: a crash never leaves a half-written backup behind.
    const temporary = `${path}.tmp`;
    writeFileSync(temporary, JSON.stringify(backup, null, 1));
    checkBackup(JSON.parse(readFileSync(temporary, 'utf8')));
    renameSync(temporary, path);
    return { path, backup };
}

/**
 * Deletes backups older than keepDays, but always keeps the keepMin newest ones,
 * so a long time without backups never empties the folder.
 */
export function pruneBackups(dir, { keepDays = 30, keepMin = 10, now = new Date() } = {}) {
    const limit = new Date(now);
    limit.setDate(limit.getDate() - keepDays);
    const oldestKept = localDay(limit);
    const removed = [];
    listBackups(dir).forEach((file, index) => {
        if (index >= keepMin && file.day < oldestKept) {
            unlinkSync(file.path);
            removed.push(file.name);
        }
    });
    return removed;
}

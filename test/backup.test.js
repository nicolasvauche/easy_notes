import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { NoteStore } from '../public/js/store.js';
import { applyRestore, checkBackup, createBackup, planRestore } from '../scripts/lib/backup.mjs';
import { backupFileName, listBackups, pruneBackups, writeBackupFile } from '../scripts/lib/backup-files.mjs';
import { memoryDb, syncOnce, tick } from './helpers.js';

async function notebook() {
    const db = memoryDb('server');
    const store = new NoteStore(db);
    const { notes } = await store.recordSession('#r Point projet\n#t Envoyer le devis\n---\n#i Mode sombre\n#p Appeler le garage');
    return { db, store, notes };
}

const titles = async (store) => (await store.allNotes()).map((n) => n.title).sort();

test('a backup holds every live note and session, not the deleted ones', async () => {
    const { db, store, notes } = await notebook();
    await store.deleteNote(notes[3]._id);

    const backup = await createBackup(db);

    assert.equal(backup.notes, 3);
    assert.equal(backup.count, 4, '3 notes + 1 session');
    assert.ok(backup.docs.every((doc) => !doc._deleted));
    assert.doesNotThrow(() => checkBackup(JSON.parse(JSON.stringify(backup))));
});

test('a truncated or foreign file is refused', async () => {
    const { db } = await notebook();
    const backup = await createBackup(db);

    assert.throws(() => checkBackup({ ...backup, docs: backup.docs.slice(1) }), /incomplète/);
    assert.throws(() => checkBackup({ rows: [] }), /pas une sauvegarde/);
});

test('deleted notes come back, and reach a device at the next sync', async () => {
    const { db, store, notes } = await notebook();
    const phone = memoryDb('phone');
    await syncOnce(phone, db);
    const backup = await createBackup(db);

    // A bug deletes everything, and the deletion spreads to the phone.
    for (const note of notes) await store.deleteNote(note._id);
    await syncOnce(phone, db);
    assert.deepEqual(await titles(new NoteStore(phone)), []);

    const plan = await planRestore(db, backup);
    assert.equal(plan.deleted.length, 4);
    assert.equal(await applyRestore(db, plan), 4);
    await syncOnce(phone, db);

    const expected = ['Appeler le garage', 'Envoyer le devis', 'Mode sombre', 'Point projet'];
    assert.deepEqual(await titles(store), expected);
    assert.deepEqual(await titles(new NoteStore(phone)), expected);
    const task = (await store.allNotes()).find((n) => n.type === 'todo');
    assert.equal(task.meetingId, notes[0]._id, 'the task is linked to its meeting again');
});

test('notes modified or created after the backup are kept, unless overwrite is asked', async () => {
    const { db, store, notes } = await notebook();
    const backup = await createBackup(db);
    await tick();
    await store.updateNote(notes[2]._id, { title: 'Mode sombre et clair' });
    await store.recordSession('#i Écrite après la sauvegarde');

    const plan = await planRestore(db, backup);
    assert.equal(plan.changed.length, 1);
    assert.equal(plan.toWrite.length, 0);
    await applyRestore(db, plan);
    assert.ok((await titles(store)).includes('Mode sombre et clair'));

    await applyRestore(db, await planRestore(db, backup, { overwrite: true }));
    const after = await titles(store);
    assert.ok(after.includes('Mode sombre'));
    assert.ok(after.includes('Écrite après la sauvegarde'), 'newer notes are never touched');
});

test('a backup restores into an empty database', async () => {
    const { db } = await notebook();
    const backup = await createBackup(db);
    const fresh = memoryDb('fresh');

    const plan = await planRestore(fresh, backup);
    assert.equal(plan.missing.length, backup.count);
    await applyRestore(fresh, plan);

    assert.equal((await createBackup(fresh)).count, backup.count);
    assert.equal((await planRestore(fresh, backup)).same.length, backup.count, 'a second run has nothing to do');
});

test('restored notes win over an older edit still waiting on a device', async () => {
    const { db, store, notes } = await notebook();
    const phone = memoryDb('phone');
    await syncOnce(phone, db);
    const backup = await createBackup(db);

    await store.deleteNote(notes[2]._id);
    await syncOnce(phone, db);
    await applyRestore(db, await planRestore(db, backup));
    await syncOnce(phone, db);

    assert.ok((await titles(new NoteStore(phone))).includes('Mode sombre'));
});

test('backup files are verified, and old ones pruned without emptying the folder', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'easy-notes-backups-'));
    try {
        const { db } = await notebook();
        const { path } = await writeBackupFile(db, dir, { now: new Date(2026, 11, 3, 9, 5, 7) });
        assert.match(path, /easy-notes_2026-12-03_090507\.json$/);
        assert.deepEqual(readdirSync(dir), ['easy-notes_2026-12-03_090507.json'], 'no temporary file left');

        // 40 days of daily backups, from 2026-10-25 to 2026-12-03.
        for (let day = 0; day < 40; day++) {
            const date = new Date(2026, 9, 25 + day, 12);
            writeFileSync(join(dir, backupFileName(date)), '{}');
        }
        const removed = pruneBackups(dir, { keepDays: 30, keepMin: 10, now: new Date(2026, 11, 3, 13) });
        const kept = listBackups(dir);
        assert.equal(kept.at(-1).day, '2026-11-03', '30 days back are kept');
        assert.equal(removed.length, 9);

        // Months without backups: the newest ones are still kept.
        const later = pruneBackups(dir, { keepDays: 30, keepMin: 10, now: new Date(2027, 5, 1) });
        assert.equal(listBackups(dir).length, 10);
        assert.equal(later.length, kept.length - 10);
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
});

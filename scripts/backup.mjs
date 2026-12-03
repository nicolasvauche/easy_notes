// npm run backup            → saves the notes now
// npm run backup -- --daily → saves only if today has no backup yet (scheduled task)
// Options: --label avant-maj, --dir <folder>, --url <database>, --keep-days 30, --keep-min 10
import { backupDir, databaseUrl, flag, option } from './lib/env.mjs';
import { httpDb } from './lib/backup.mjs';
import { listBackups, localDay, log, pruneBackups, writeBackupFile } from './lib/backup-files.mjs';

const dir = option('dir') ?? backupDir();
const db = httpDb(option('url') ?? databaseUrl());

async function run() {
    if (flag('daily') && listBackups(dir).some((file) => file.day === localDay(new Date()))) {
        return;
    }
    const { path, backup } = await writeBackupFile(db, dir, { label: option('label', '') });
    const removed = pruneBackups(dir, {
        keepDays: Number(option('keep-days', 30)),
        keepMin: Number(option('keep-min', 10)),
    });
    const summary = `OK ${backup.notes} notes (${backup.count} documents) → ${path}`;
    log(dir, summary + (removed.length ? ` ; supprimées : ${removed.join(', ')}` : ''));
    console.log(`Sauvegarde : ${backup.notes} notes (${backup.count} documents)`);
    console.log(path);
    if (removed.length) console.log(`Anciennes sauvegardes supprimées : ${removed.length}`);
}

try {
    await run();
} catch (error) {
    log(dir, `ÉCHEC ${error.message}`);
    console.error(`Sauvegarde impossible : ${error.message}`);
    // exitCode, not exit(): exiting while fetch closes its sockets crashes Node on Windows.
    process.exitCode = 1;
}

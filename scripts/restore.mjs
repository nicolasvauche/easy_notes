// npm run restore -- <fichier.json>              → shows what would be restored, changes nothing
// npm run restore -- <fichier.json> --apply      → restores the deleted or missing notes
// npm run restore -- <fichier.json> --overwrite --apply
//                                                → also puts back notes modified since the backup
// Without a file: uses the newest backup. Notes created after the backup are never touched.
// Before writing anything, the current state is saved (label "avant-restauration").
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { backupDir, databaseUrl, flag, option, positional } from './lib/env.mjs';
import { applyRestore, checkBackup, httpDb, planRestore } from './lib/backup.mjs';
import { listBackups, log, writeBackupFile } from './lib/backup-files.mjs';

const dir = option('dir') ?? backupDir();
const db = httpDb(option('url') ?? databaseUrl());
const overwrite = flag('overwrite');
const apply = flag('apply');

const title = (doc) => doc.title ?? (doc.kind === 'session' ? `session du ${doc.createdAt?.slice(0, 10)}` : doc._id);

try {
    const file = positional()[0] ?? listBackups(dir)[0]?.path;
    if (!file) throw new Error(`Aucune sauvegarde dans ${dir}.`);
    const backup = checkBackup(JSON.parse(readFileSync(file, 'utf8')));
    console.log(`Sauvegarde du ${new Date(backup.createdAt).toLocaleString('fr-FR')} : ${basename(file)}`);
    console.log(`Base : ${db.url}\n`);

    const plan = await planRestore(db, backup, { overwrite });
    const show = (label, items) => {
        if (!items.length) return;
        console.log(`${label} (${items.length}) :`);
        for (const { doc } of items.slice(0, 20)) console.log(`  - ${title(doc)}`);
        if (items.length > 20) console.log(`  … et ${items.length - 20} autres`);
    };
    show('Supprimées depuis, à restaurer', plan.deleted);
    show('Absentes de la base, à recréer', plan.missing);
    show(overwrite ? 'Modifiées depuis, à remettre comme dans la sauvegarde' : 'Modifiées depuis, conservées telles quelles (--overwrite pour les remplacer)', plan.changed);
    console.log(`Identiques : ${plan.same.length}\n`);

    if (!plan.toWrite.length) {
        console.log('Rien à restaurer.');
    } else if (!apply) {
        console.log(`Simulation : rien n'a été modifié. Relancez avec --apply pour restaurer ${plan.toWrite.length} document(s).`);
    } else {
        const safety = await writeBackupFile(db, dir, { label: 'avant-restauration' });
        console.log(`État actuel sauvegardé d'abord : ${safety.path}`);
        const written = await applyRestore(db, plan);
        log(dir, `RESTAURATION ${written} documents depuis ${basename(file)}`);
        console.log(`${written} document(s) restauré(s). Les appareils les recevront à leur prochaine synchronisation.`);
    }
} catch (error) {
    console.error(`Restauration impossible : ${error.message}`);
    process.exitCode = 1;
}

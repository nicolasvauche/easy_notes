// Shared settings for the command-line scripts, read from .env.
import { existsSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

if (existsSync(join(root, '.env'))) {
    process.loadEnvFile(join(root, '.env'));
}

/** The notes database, through Caddy (which adds the CouchDB credentials). */
export const databaseUrl = () => `http://localhost:${process.env.HTTP_PORT || 8082}/db`;

/** Where backups go: BACKUP_DIR in .env, or backups/ in the project. */
export function backupDir() {
    const dir = process.env.BACKUP_DIR?.trim();
    if (!dir) return join(root, 'backups');
    return isAbsolute(dir) ? dir : resolve(root, dir);
}

/** --name value or --name=value from the command line. */
export function option(name, fallback = undefined) {
    const args = process.argv.slice(2);
    const index = args.findIndex((arg) => arg === `--${name}` || arg.startsWith(`--${name}=`));
    if (index === -1) return fallback;
    const arg = args[index];
    return arg.includes('=') ? arg.slice(arg.indexOf('=') + 1) : args[index + 1];
}

export const flag = (name) => process.argv.slice(2).includes(`--${name}`);

/** Command-line arguments that are not options. */
export function positional() {
    const args = process.argv.slice(2);
    const result = [];
    for (let i = 0; i < args.length; i++) {
        if (args[i].startsWith('--')) {
            if (!args[i].includes('=') && args[i + 1] && !args[i + 1].startsWith('--') && VALUE_OPTIONS.has(args[i].slice(2))) i++;
            continue;
        }
        result.push(args[i]);
    }
    return result;
}

const VALUE_OPTIONS = new Set(['dir', 'url', 'label', 'keep-days', 'keep-min']);

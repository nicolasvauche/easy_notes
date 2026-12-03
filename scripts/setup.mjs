// Creates .env with a random CouchDB admin password (once), then vendors the browser libraries.
// The password never reaches the browser: Caddy adds it when proxying /db to CouchDB.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const envPath = join(root, '.env');

if (existsSync(envPath)) {
    console.log('.env existe déjà : identifiants conservés.');
} else {
    const example = readFileSync(join(root, '.env.example'), 'utf8');
    const user = 'easynotes';
    const password = randomBytes(24).toString('base64url');
    const basic = Buffer.from(`${user}:${password}`).toString('base64');
    const env = example
        .replace(/^COUCHDB_USER=.*$/m, `COUCHDB_USER=${user}`)
        .replace(/^COUCHDB_PASSWORD=.*$/m, `COUCHDB_PASSWORD=${password}`)
        .replace(/^COUCHDB_BASIC_AUTH=.*$/m, `COUCHDB_BASIC_AUTH=${basic}`);
    writeFileSync(envPath, env);
    console.log('.env créé avec un mot de passe CouchDB aléatoire.');
}

// Git hook that refuses a commit whose app version is out of date (see scripts/version.mjs).
try {
    execFileSync('git', ['config', 'core.hooksPath', '.githooks'], { cwd: root, stdio: 'ignore' });
} catch {
    // Not a git checkout: nothing to set up.
}

await import('./vendor.mjs');

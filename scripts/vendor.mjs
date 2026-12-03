// Copies the browser builds of the dependencies into public/vendor.
// The app has no build step: these files are served and cached as they are.
import { copyFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const target = join(root, 'public', 'vendor');
mkdirSync(target, { recursive: true });

const files = {
    'pouchdb/dist/pouchdb.min.js': 'pouchdb.min.js',
    'marked/lib/marked.esm.js': 'marked.esm.js',
    'dompurify/dist/purify.es.mjs': 'purify.es.mjs',
};

for (const [from, to] of Object.entries(files)) {
    copyFileSync(join(root, 'node_modules', from), join(target, to));
    console.log(`public/vendor/${to}`);
}

// New library files mean a new app version for the devices.
const { stamp } = await import('./version.mjs');
console.log(`Version ${stamp().id}`);

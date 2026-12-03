import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeVersion, isUpToDate } from '../scripts/version.mjs';

test('the version stamped in sw.js matches the files of public/', () => {
    assert.ok(isUpToDate(), 'public/ a changé : lancez « npm run version » pour que les appareils se mettent à jour.');
});

test('the service worker caches every file of the app', () => {
    const { shell } = computeVersion();
    for (const path of ['/', '/index.html', '/js/app.js', '/js/version.js', '/vendor/pouchdb.min.js', '/css/app.css']) {
        assert.ok(shell.includes(path), path);
    }
    assert.ok(!shell.includes('/sw.js'), 'the service worker never caches itself');
});

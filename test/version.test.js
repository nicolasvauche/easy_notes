import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { computeVersion, isUpToDate, readStamp } from '../scripts/version.mjs';

test('the version stamped in sw.js matches the files of public/ and package.json', () => {
    assert.ok(isUpToDate(), 'public/ ou package.json a changé : lancez « npm run version » pour que les appareils se mettent à jour.');
});

test('the version number comes from package.json, marked +dev between releases', () => {
    const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
    const stamp = readStamp();
    assert.equal(stamp.number, version);
    assert.equal(stamp.label, stamp.dev ? `${version}+dev` : version);
    assert.equal(stamp.dev, stamp.id !== stamp.releaseId);
});

test('the service worker caches every file of the app', () => {
    const { shell } = computeVersion();
    for (const path of ['/', '/index.html', '/js/app.js', '/js/version.js', '/js/releases.js', '/vendor/pouchdb.min.js', '/css/app.css']) {
        assert.ok(shell.includes(path), path);
    }
    assert.ok(!shell.includes('/sw.js'), 'the service worker never caches itself');
});

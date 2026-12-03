import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addEntry, makeEntry, parseCommits, releaseLevel, toMarkdown } from '../scripts/lib/changelog.mjs';
import { compareVersions, releaseNotesHtml, releasesBetween } from '../public/js/releases.js';

const log = (...commits) => commits.map(([subject, body = '']) => `${subject}\x1f${body}\x1e`).join('\n');

test('commits are read as Conventional Commits, for the user only', () => {
    const commits = parseCommits(log(
        ['feat: ajouter le mode sombre'],
        ['fix(sync): ne plus perdre une note hors ligne'],
        ['docs: compléter le README'],
        ['chore(release): 1.0.0'],
        ['Merge branch main'],
    ));
    assert.deepEqual(commits.map((c) => [c.type, c.text]), [
        ['feat', 'Ajouter le mode sombre'],
        ['fix', 'Ne plus perdre une note hors ligne'],
        ['docs', 'Compléter le README'],
    ]);

    const entry = makeEntry('1.1.0', commits, new Date(2026, 11, 3));
    assert.deepEqual(entry, {
        version: '1.1.0', date: '2026-12-03', breaking: [],
        features: ['Ajouter le mode sombre'], fixes: ['Ne plus perdre une note hors ligne'],
    });
});

test('the level follows the most important commit', () => {
    const level = (...commits) => releaseLevel(parseCommits(log(...commits)));
    assert.equal(level(['docs: x'], ['chore: y']), null);
    assert.equal(level(['fix: x'], ['docs: y']), 'patch');
    assert.equal(level(['fix: x'], ['feat: y']), 'minor');
    assert.equal(level(['feat!: changer le format des notes']), 'major');
    assert.equal(level(['refactor: x', 'BREAKING CHANGE: format des notes']), 'major');
});

test('the changelog keeps one entry per version, newest first', () => {
    let entries = addEntry([], makeEntry('1.0.0', parseCommits(log(['feat: a'])), new Date(2026, 11, 3)));
    entries = addEntry(entries, makeEntry('1.1.0', parseCommits(log(['fix: b'])), new Date(2026, 11, 10)));
    entries = addEntry(entries, makeEntry('1.1.0', parseCommits(log(['fix: c'])), new Date(2026, 11, 10)));
    assert.deepEqual(entries.map((e) => e.version), ['1.1.0', '1.0.0']);
    assert.deepEqual(entries[0].fixes, ['C']);

    const markdown = toMarkdown(entries);
    assert.match(markdown, /## 1\.1\.0 — 10 décembre 2026\n\n### Corrections\n\n- C/);
    assert.ok(markdown.indexOf('1.1.0') < markdown.indexOf('1.0.0'));
});

test('the banner shows the releases between the installed version and the new one', () => {
    assert.ok(compareVersions('1.10.0', '1.9.3') > 0);
    assert.equal(compareVersions('1.2.0+dev', '1.2.0'), 0);

    const entries = ['1.3.0', '1.2.1', '1.2.0', '1.1.0'].map((version) => ({ version, date: '2026-12-03', breaking: [], features: [`F ${version}`], fixes: [] }));
    assert.deepEqual(releasesBetween(entries, '1.1.0', '1.2.1').map((e) => e.version), ['1.2.1', '1.2.0']);
    assert.deepEqual(releasesBetween(entries, '1.3.0+dev', '1.3.0'), [], 'a work-in-progress version has no notes');

    const html = releaseNotesHtml([{ version: '1.2.0', date: '2026-12-03', breaking: [], features: ['<b>x</b>'], fixes: [] }]);
    assert.match(html, /Nouveautés/);
    assert.match(html, /&lt;b&gt;x&lt;\/b&gt;/, 'notes are escaped');
    assert.doesNotMatch(html, /Version 1\.2\.0/, 'no heading for a single release');
});

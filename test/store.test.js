import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NoteStore, cleanTags } from '../public/js/store.js';
import { countByType, filterNotes, tagCounts } from '../public/js/query.js';
import { memoryDb } from './helpers.js';

const SAMPLE = '#r #alpha Point projet\n- Budget validé\n#t Envoyer le devis\n---\n#i Mode sombre\n#p Appeler le garage';

test('a session is saved with its notes and the meeting link', async () => {
    const store = new NoteStore(memoryDb());
    const { session, notes } = await store.recordSession(SAMPLE);

    assert.equal(notes.length, 4);
    assert.deepEqual(session.noteIds, notes.map((n) => n._id));

    const all = await store.allNotes();
    const meeting = all.find((n) => n.type === 'reunion');
    const task = all.find((n) => n.type === 'todo');
    assert.equal(task.meetingId, meeting._id);
    assert.deepEqual(task.tags, ['alpha']);
    assert.equal(meeting.body, '- Budget validé');
    assert.equal((await store.allSessions())[0].rawText, SAMPLE);
    assert.deepEqual(all.map((n) => n.title), ['Appeler le garage', 'Mode sombre', 'Envoyer le devis', 'Point projet'],
        'last written first, in a stable order');
});

test('changing a meeting into a reminder releases its tasks', async () => {
    const store = new NoteStore(memoryDb());
    const { notes } = await store.recordSession('#r Appeler le garage\n#t Prendre RDV');

    await store.updateNote(notes[0]._id, { type: 'rappel' });

    const [reminder, task] = await Promise.all(notes.map((n) => store.getNote(n._id)));
    assert.equal(reminder.type, 'rappel');
    assert.equal(task.type, 'todo');
    assert.equal(task.meetingId, null);
});

test('changing a task into an idea drops its meeting and done state', async () => {
    const store = new NoteStore(memoryDb());
    const { notes } = await store.recordSession('#r Point\n#t Refaire le site');
    await store.toggleDone(notes[1]._id);

    const idea = await store.updateNote(notes[1]._id, { type: 'idee' });

    assert.equal(idea.meetingId, null);
    assert.equal(idea.done, false);
    assert.equal(idea.doneAt, null);
});

test('editing cleans tags and refuses an empty title', async () => {
    const store = new NoteStore(memoryDb());
    const { notes } = await store.recordSession('#i Brouillon');

    const note = await store.updateNote(notes[0]._id, { title: ' Final ', tags: '#Projet, client projet', body: '\n**ok**\n' });
    assert.equal(note.title, 'Final');
    assert.deepEqual(note.tags, ['projet', 'client']);
    assert.equal(note.body, '**ok**');

    await assert.rejects(store.updateNote(notes[0]._id, { title: '  ' }), /titre/);
});

test('deleting a meeting keeps its tasks', async () => {
    const store = new NoteStore(memoryDb());
    const { notes } = await store.recordSession('#r Point\n#t Tâche');

    await store.deleteNote(notes[0]._id);

    const all = await store.allNotes();
    assert.deepEqual(all.map((n) => n.title), ['Tâche']);
    assert.equal(all[0].meetingId, null);
    assert.equal(await store.getNote(notes[0]._id), null);
});

test('search ignores accents and case, filters by tag, date and status', async () => {
    const store = new NoteStore(memoryDb());
    await store.recordSession('#i #alpha Idée géniale\n#i Autre chose\n#p #beta Pense-bête\n#t A\n#t B', new Date(2026, 11, 2, 10));
    const all = await store.allNotes();
    await store.toggleDone(all.find((n) => n.title === 'A')._id);
    const notes = await store.allNotes();

    assert.equal(filterNotes(notes, { q: 'GENIALE' }).length, 1);
    assert.equal(filterNotes(notes, { q: 'idee genia' }).length, 1);
    assert.deepEqual(filterNotes(notes, { tag: 'beta' }).map((n) => n.title), ['Pense-bête']);
    assert.equal(filterNotes(notes, { type: 'idee' }).length, 2);
    assert.equal(filterNotes(notes, { from: '2026-12-02', to: '2026-12-02' }).length, 5);
    assert.equal(filterNotes(notes, { from: '2026-12-03' }).length, 0);
    assert.deepEqual(filterNotes(notes, { type: 'todo' }).map((n) => n.title), ['B']);
    assert.deepEqual(filterNotes(notes, { type: 'todo', status: 'fait' }).map((n) => n.title), ['A']);
    assert.deepEqual(filterNotes(notes, { type: 'todo', status: 'tout' }).map((n) => n.done), [false, true]);

    assert.deepEqual(tagCounts(notes), [['alpha', 1], ['beta', 1]]);
    assert.deepEqual(countByType(notes), { idee: 2, rappel: 1, todo: 1 });
});

test('cleanTags accepts strings and lists', () => {
    assert.deepEqual(cleanTags('#A, b  #a'), ['a', 'b']);
    assert.deepEqual(cleanTags(['X', '', '#y']), ['x', 'y']);
});

test('a body edited by dictation gets Markdown bullets too', async () => {
    const store = new NoteStore(memoryDb());
    const { notes } = await store.recordSession('#i Liste');
    const updated = await store.updateNote(notes[0]._id, { body: '–un\n–deux' });
    assert.equal(updated.body, '- un\n- deux');
});

test('a session without any tagged note is refused and saves nothing', async () => {
    const db = memoryDb();
    const store = new NoteStore(db);

    await assert.rejects(store.recordSession('test'), /n'appartient à aucune note/);
    await assert.rejects(store.recordSession('#t'), /Aucune note reconnue/);
    assert.equal((await store.allNotes()).length, 0);
    assert.equal((await db.allDocs()).rows.length, 0, 'no session document either');
});

test('tagged notes are saved and text outside any note is given back', async () => {
    const store = new NoteStore(memoryDb());
    const { notes, orphans } = await store.recordSession('Penser à ça\n#t Faire X\n---\nen vrac\n#i Idée');

    assert.deepEqual(notes.map((n) => n.title), ['Faire X', 'Idée']);
    assert.deepEqual(orphans, ['Penser à ça', 'en vrac']);
    assert.deepEqual((await store.allNotes()).map((n) => n.title).sort(), ['Faire X', 'Idée']);
});

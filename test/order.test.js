// Priority order of the notes of a category, chosen by drag and drop.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NoteStore } from '../public/js/store.js';
import { filterNotes, moveInOrder, sortByOrder } from '../public/js/query.js';
import { resolveConflicts } from '../public/js/conflicts.js';
import { memoryDb, syncOnce, tick } from './helpers.js';

const note = (id) => ({ _id: id });
const ids = (list) => list.map((n) => n._id);

test('placed notes follow the chosen order, new ones come first', () => {
    const notes = ['new', 'c', 'b', 'a'].map(note); // newest first, as the store gives them
    assert.deepEqual(ids(sortByOrder(notes, ['a', 'gone', 'b', 'c'])), ['new', 'a', 'b', 'c']);
    assert.deepEqual(ids(sortByOrder(notes)), ['new', 'c', 'b', 'a'], 'no order: newest first');
});

test('a note lands between its neighbours, even when a filter hides some notes', () => {
    const order = ['a', 'b', 'c', 'd'];
    assert.deepEqual(moveInOrder(order, 'd', { before: 'b', after: 'a' }), ['a', 'd', 'b', 'c']);
    assert.deepEqual(moveInOrder(order, 'a', { before: null, after: 'd' }), ['b', 'c', 'd', 'a'], 'dropped last');
    assert.deepEqual(moveInOrder(order, 'c', { before: 'a', after: null }), ['c', 'a', 'b', 'd'], 'dropped first');
    // "b" hidden by a filter: dropping "d" right above "c" still puts it above "c".
    assert.deepEqual(moveInOrder(order, 'd', { before: 'c', after: 'a' }), ['a', 'b', 'd', 'c']);
});

test('moving a note saves the order of its category, without touching the note', async () => {
    const store = new NoteStore(memoryDb());
    const { notes } = await store.recordSession('#i Un\n#i Deux\n#i Trois\n#p Rappel');
    const [one, two, three] = notes;
    const before = await store.getNote(one._id);

    await store.moveNote(one._id, { before: three._id });

    const shown = filterNotes(await store.allNotes(), { type: 'idee' }, (await store.allOrders()).get('idee'));
    assert.deepEqual(shown.map((n) => n.title), ['Un', 'Trois', 'Deux']);
    assert.equal((await store.getNote(one._id))._rev, before._rev, 'the note itself is unchanged');
    assert.equal((await store.allOrders()).get('rappel'), undefined, 'other categories keep their order');

    await store.recordSession('#i Quatre');
    const withNew = filterNotes(await store.allNotes(), { type: 'idee' }, (await store.allOrders()).get('idee'));
    assert.deepEqual(withNew.map((n) => n.title), ['Quatre', 'Un', 'Trois', 'Deux'], 'a new note arrives on top');

    await store.deleteNote(three._id);
    await store.moveNote(two._id, { after: one._id });
    assert.equal((await store.allOrders()).get('idee').includes(three._id), false, 'deleted notes leave the order');
});

test('the todo status filter keeps the chosen order', async () => {
    const store = new NoteStore(memoryDb());
    const { notes } = await store.recordSession('#t A\n#t B\n#t C');
    await store.moveNote(notes[0]._id, { before: notes[2]._id });
    await store.toggleDone(notes[1]._id);

    const order = (await store.allOrders()).get('todo');
    const all = await store.allNotes();
    assert.deepEqual(filterNotes(all, { type: 'todo' }, order).map((n) => n.title), ['A', 'C']);
    assert.deepEqual(filterNotes(all, { type: 'todo', status: 'tout' }, order).map((n) => n.title), ['A', 'C', 'B']);
});

async function syncAll(server, devices) {
    for (let round = 0; round < 2; round++) {
        for (const device of devices) {
            await syncOnce(device, server);
            await resolveConflicts(device);
            await syncOnce(device, server);
        }
    }
}

test('a reorder on the PC and an edit of the same note on the phone both survive', async () => {
    const [server, pc, phone] = [memoryDb('server'), memoryDb('pc'), memoryDb('phone')];
    const pcStore = new NoteStore(pc);
    const phoneStore = new NoteStore(phone);
    const { notes } = await pcStore.recordSession('#i Un\n#i Deux');
    await syncAll(server, [pc, phone]);

    await pcStore.moveNote(notes[0]._id, { after: notes[1]._id });
    await tick();
    await phoneStore.updateNote(notes[0]._id, { body: 'Écrit sur le téléphone' });
    await syncAll(server, [pc, phone]);

    for (const store of [pcStore, phoneStore]) {
        const shown = filterNotes(await store.allNotes(), { type: 'idee' }, (await store.allOrders()).get('idee'));
        assert.deepEqual(shown.map((n) => n.title), ['Deux', 'Un']);
        assert.equal(shown[1].body, 'Écrit sur le téléphone');
    }
});

test('when both devices reorder the same category, the latest order wins everywhere', async () => {
    const [server, pc, phone] = [memoryDb('server'), memoryDb('pc'), memoryDb('phone')];
    const pcStore = new NoteStore(pc);
    const phoneStore = new NoteStore(phone);
    const { notes } = await pcStore.recordSession('#i A\n#i B\n#i C');
    await syncAll(server, [pc, phone]);

    await pcStore.moveNote(notes[0]._id, { before: notes[1]._id });
    await tick();
    await phoneStore.moveNote(notes[2]._id, { after: notes[0]._id });
    await syncAll(server, [pc, phone]);

    const pcOrder = (await pcStore.allOrders()).get('idee');
    assert.deepEqual(pcOrder, (await phoneStore.allOrders()).get('idee'));
    assert.equal(pcOrder.at(-1), notes[2]._id, 'the phone moved last');
});

// Scenarios between two devices (PC and iPhone) and the server, all in memory.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NoteStore } from '../public/js/store.js';
import { resolveConflicts } from '../public/js/conflicts.js';
import { memoryDb, syncOnce, tick } from './helpers.js';

function setup() {
    const server = memoryDb('server');
    const pc = memoryDb('pc');
    const phone = memoryDb('phone');
    return { server, pc, phone, pcStore: new NoteStore(pc), phoneStore: new NoteStore(phone) };
}

/** Both devices sync and resolve conflicts, twice, like the app does when reconnecting. */
async function syncAll({ server, pc, phone }) {
    for (let round = 0; round < 2; round++) {
        for (const device of [pc, phone]) {
            await syncOnce(device, server);
            await resolveConflicts(device);
            await syncOnce(device, server);
        }
    }
}

async function snapshot(store) {
    return (await store.allNotes()).map(({ _rev, ...note }) => note);
}

test('notes written offline on both devices all end up everywhere', async () => {
    const env = setup();
    await env.pcStore.recordSession('#i Écrit sur le PC');
    await env.phoneStore.recordSession('#r Réunion dans le train\n#t Rappeler Paul');

    await syncAll(env);

    const titles = (await env.pcStore.allNotes()).map((n) => n.title).sort();
    assert.deepEqual(titles, ['Rappeler Paul', 'Réunion dans le train', 'Écrit sur le PC']);
    assert.deepEqual(await snapshot(env.pcStore), await snapshot(env.phoneStore));
    assert.equal((await env.phoneStore.allSessions()).length, 2);
});

// CouchDB alone picks a winner from the revision hash, which is right half of the time:
// run both orders, several times, so a broken resolver cannot pass by luck.
for (const lastEditor of ['phone', 'pc']) {
    test(`the most recent edit wins when both devices changed the same note (last: ${lastEditor})`, async () => {
        for (let attempt = 0; attempt < 4; attempt++) {
            const env = setup();
            const { notes } = await env.pcStore.recordSession(`#i Titre initial ${attempt}`);
            await syncAll(env);
            const id = notes[0]._id;

            const [first, second] = lastEditor === 'phone'
                ? [[env.pcStore, 'pc'], [env.phoneStore, 'iphone']]
                : [[env.phoneStore, 'iphone'], [env.pcStore, 'pc']];
            await first[0].updateNote(id, { title: `Modifié ${first[1]}`, body: first[1] });
            await tick();
            await second[0].updateNote(id, { title: `Modifié ${second[1]}`, body: second[1] });

            await syncAll(env);

            for (const store of [env.pcStore, env.phoneStore]) {
                const note = await store.db.get(id, { conflicts: true });
                assert.equal(note.body, second[1], `attempt ${attempt}`);
                assert.equal(note._conflicts, undefined, 'no conflict left');
            }
        }
    });
}

test('an older edit does not resurrect a more recent deletion', async () => {
    const env = setup();
    const { notes } = await env.pcStore.recordSession('#p À jeter');
    await syncAll(env);
    const id = notes[0]._id;

    await env.phoneStore.updateNote(id, { title: 'Modifié avant' });
    await tick();
    await env.pcStore.deleteNote(id);

    await syncAll(env);

    assert.equal(await env.pcStore.getNote(id), null);
    assert.equal(await env.phoneStore.getNote(id), null);
});

test('a more recent edit wins over an older deletion', async () => {
    const env = setup();
    const { notes } = await env.pcStore.recordSession('#p À garder');
    await syncAll(env);
    const id = notes[0]._id;

    await env.pcStore.deleteNote(id);
    await tick();
    await env.phoneStore.updateNote(id, { title: 'Finalement gardée' });

    await syncAll(env);

    assert.equal((await env.pcStore.getNote(id))?.title, 'Finalement gardée');
    assert.equal((await env.phoneStore.getNote(id))?.title, 'Finalement gardée');
});

test('ticking a task on the phone shows on the PC', async () => {
    const env = setup();
    const { notes } = await env.pcStore.recordSession('#t Acheter du pain');
    await syncAll(env);

    await env.phoneStore.toggleDone(notes[0]._id);
    await syncAll(env);

    assert.equal((await env.pcStore.getNote(notes[0]._id)).done, true);
});

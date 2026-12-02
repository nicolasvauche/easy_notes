import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseSession } from '../public/js/parser.js';

test('each type tag starts a note', () => {
    const notes = parseSession("#i Un mode sombre\npour l'appli client\n\n#p Appeler le garage vendredi\n#t Réserver la salle");

    assert.equal(notes.length, 3);
    assert.deepEqual(notes.map((n) => n.type), ['idee', 'rappel', 'todo']);
    assert.equal(notes[0].title, 'Un mode sombre');
    assert.equal(notes[0].body, "pour l'appli client");
    assert.equal(notes[2].meetingIndex, null);
});

test('long forms, accents and case are accepted', () => {
    const notes = parseSession('#Réunion Point A\n#IDEE B\n#rappel C\n#todo D\n#pb E');

    assert.deepEqual(notes.map((n) => n.type), ['reunion', 'idee', 'rappel', 'todo', 'rappel']);
});

test('a task inside a meeting is linked and the meeting goes on', () => {
    const [meeting, linked, alone] = parseSession(
        '#r #alpha Point projet Alpha\n- Budget validé\n#t Envoyer le devis à Paul #urgent\n- Livraison repoussée\n---\n#t Tâche indépendante',
    );

    assert.equal(meeting.type, 'reunion');
    assert.equal(meeting.title, 'Point projet Alpha');
    assert.deepEqual(meeting.tags, ['alpha']);
    assert.equal(meeting.body, '- Budget validé\n- Livraison repoussée');

    assert.equal(linked.type, 'todo');
    assert.equal(linked.title, 'Envoyer le devis à Paul');
    assert.equal(linked.meetingIndex, 0);
    assert.deepEqual(linked.tags, ['alpha', 'urgent']);

    assert.equal(alone.meetingIndex, null, 'a "---" line closes the meeting');
});

test('another type tag closes the meeting', () => {
    const notes = parseSession('#r Réunion\n#i Idée\n#t Tâche');

    assert.equal(notes[2].meetingIndex, null);
});

test('unknown tags and Markdown headings stay in the body', () => {
    const notes = parseSession("#r Point\n# Décisions\n#alpha n'est pas un type\n## Suite");

    assert.equal(notes.length, 1);
    assert.equal(notes[0].body, "# Décisions\n#alpha n'est pas un type\n## Suite");
});

test('text before the first tag becomes an idea', () => {
    const notes = parseSession('Penser à ça\nencore\n#t Faire X');

    assert.equal(notes[0].type, 'idee');
    assert.equal(notes[0].title, 'Penser à ça');
    assert.equal(notes[0].body, 'encore');
});

test('an empty title takes the first body line and lone tags are dropped', () => {
    const notes = parseSession('#i\nTitre en dessous\nDétail\n#t\n#r', new Date(2026, 11, 2));

    assert.equal(notes.length, 2);
    assert.equal(notes[0].title, 'Titre en dessous');
    assert.equal(notes[0].body, 'Détail');
    assert.equal(notes[1].type, 'reunion');
    assert.equal(notes[1].title, 'Réunion du 02/12/2026');
});

test('Windows line endings', () => {
    const notes = parseSession('#i A\r\nligne\r\n#t B\r\n');

    assert.equal(notes[0].body, 'ligne');
    assert.equal(notes[1].title, 'B');
});

test('HTML entities are not mistaken for tags', () => {
    const [note] = parseSession('#i Voir &#39;ici&#39; #ok');

    assert.deepEqual(note.tags, ['ok']);
});

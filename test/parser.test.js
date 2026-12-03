import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeSession, parseSession } from '../public/js/parser.js';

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

test('text outside any note is reported, not turned into an idea', () => {
    const { notes, orphans } = analyzeSession('Penser à ça\n\nencore\n#t Faire X\n---\naprès le séparateur');

    assert.deepEqual(notes.map((n) => [n.type, n.title]), [['todo', 'Faire X']]);
    assert.deepEqual(orphans, ['Penser à ça', 'encore', 'après le séparateur']);
    assert.deepEqual(analyzeSession('#i A\nsuite').orphans, [], 'body lines belong to their note');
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

test('dictated words start notes like the tags ("réunion deux points test")', () => {
    // What iOS dictation typed, with a no-break space before the colon on the second line.
    const notes = parseSession('réunion : test\nle budget est validé\nTâche : envoyer le devis.\nfin de réunion\nIdée : un mode sombre.\nPense-bête : appeler le garage\nCompte rendu: point Alpha');

    assert.deepEqual(notes.map((n) => [n.type, n.title]), [
        ['reunion', 'Test'],
        ['todo', 'Envoyer le devis'],
        ['idee', 'Un mode sombre'],
        ['rappel', 'Appeler le garage'],
        ['reunion', 'Point Alpha'],
    ]);
    assert.equal(notes[0].body, 'le budget est validé');
    assert.equal(notes[1].meetingIndex, 0, 'a dictated task inside a meeting is linked to it');
    assert.equal(notes[2].meetingIndex, null);
});

test('only known words followed by a colon start a note', () => {
    const notes = parseSession('Réunion : Point projet\nRemarque : rien de neuf\nÀ noter : la salle change\n- Idée : pas en début de ligne\nIl faut finir la réunion à midi');

    assert.equal(notes.length, 1);
    assert.equal(notes[0].body, 'Remarque : rien de neuf\nÀ noter : la salle change\n- Idée : pas en début de ligne\nIl faut finir la réunion à midi');
});

test('a dictated meeting without title gets the default one', () => {
    const [meeting] = parseSession('Réunion :\nPoint sur le planning.', new Date(2026, 11, 3));
    assert.equal(meeting.title, 'Point sur le planning.', 'the first line becomes the title, as with #r');

    const [alone] = parseSession('Réunion :', new Date(2026, 11, 3));
    assert.equal(alone.title, 'Réunion du 03/12/2026');
});

test('dashes typed by dictation end a meeting ("tiret tiret tiret" gives en dashes)', () => {
    for (const separator of ['–––', '—-', '– – –', '———', '---']) {
        const { notes, orphans } = analyzeSession(`Réunion : point\nle budget\n${separator}\nen vrac`);
        assert.deepEqual(notes.map((n) => [n.type, n.title, n.body]), [
            ['reunion', 'Point', 'le budget'],
        ], JSON.stringify(separator));
        assert.deepEqual(orphans, ['en vrac'], 'the text after the separator is outside the meeting');
    }
    assert.equal(parseSession('#r Point\n–\nsuite')[0].body, '–\nsuite', 'a single en dash is not a separator');
});

test('dashes at the start of a line become Markdown bullets', () => {
    const [meeting] = parseSession('Réunion : point\n–idée, numéro un\n-idée numéro deux\n– troisième\n  –sous-point\n- déjà une puce\n-5 °C dehors\nun tiret–au milieu\n```\n–code\n```');
    assert.equal(meeting.body, '- idée, numéro un\n- idée numéro deux\n- troisième\n  - sous-point\n- déjà une puce\n- 5 °C dehors\nun tiret–au milieu\n```\n–code\n```');
});

test('text without any tag or dictated keyword gives no note', () => {
    assert.deepEqual(parseSession('test'), []);
    assert.deepEqual(parseSession('test\nune autre ligne\n---\nencore'), []);
    assert.deepEqual(parseSession('#alpha seulement un tag libre'), []);
    assert.deepEqual(parseSession('#t\n'), [], 'a lone tag with nothing to keep');
});

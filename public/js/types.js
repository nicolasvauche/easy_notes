// Note categories, in menu order.
export const TYPES = [
    // icon: a name from public/js/icons.js
    { value: 'reunion', label: 'Réunion', plural: 'Réunions', icon: 'users', shortcut: '#r' },
    { value: 'idee', label: 'Idée', plural: 'Idées', icon: 'bulb', shortcut: '#i' },
    { value: 'rappel', label: 'Rappel', plural: 'Rappels', icon: 'pin', shortcut: '#p' },
    { value: 'todo', label: 'Tâche', plural: 'Todo', icon: 'checkbox', shortcut: '#t' },
];

export const MEETING = 'reunion';
export const IDEA = 'idee';
export const REMINDER = 'rappel';
export const TODO = 'todo';

// Tags accepted at the start of a line (lowercase, without accents).
const ALIASES = {
    r: MEETING, reu: MEETING, reunion: MEETING,
    i: IDEA, idee: IDEA,
    // pb, pensebete: former name of the reminders, still accepted.
    p: REMINDER, pb: REMINDER, rappel: REMINDER, pensebete: REMINDER,
    t: TODO, todo: TODO,
};

// Words that start a note when dictated, followed by a colon: "Réunion : point projet".
// Voice dictation cannot type "#r", but it does type "réunion :" when you say "réunion deux points".
const SPOKEN = {
    'reunion': MEETING, 'compte rendu': MEETING,
    'idee': IDEA,
    'rappel': REMINDER, 'pense bete': REMINDER,
    'tache': TODO, 'todo': TODO, 'a faire': TODO,
};

/** Lowercase, accent-free text, used for tags lookup and search. */
export function normalize(text) {
    return String(text ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
}

export function typeFromTag(tag) {
    return ALIASES[normalize(tag)] ?? null;
}

/** Type named by a dictated word ("Réunion", "Rappel", "Tâche"…), or null. */
export function typeFromSpoken(words) {
    return SPOKEN[normalize(words).replace(/[\s-]+/g, ' ').trim()] ?? null;
}

export function typeInfo(value) {
    return TYPES.find((t) => t.value === value) ?? TYPES[1];
}

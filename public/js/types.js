// Note categories, in menu order.
export const TYPES = [
    { value: 'reunion', label: 'Réunion', plural: 'Réunions', icon: '👥', shortcut: '#r' },
    { value: 'idee', label: 'Idée', plural: 'Idées', icon: '💡', shortcut: '#i' },
    { value: 'rappel', label: 'Pense-bête', plural: 'Pense-bêtes', icon: '📌', shortcut: '#p' },
    { value: 'todo', label: 'Tâche', plural: 'Todo', icon: '☑️', shortcut: '#t' },
];

export const MEETING = 'reunion';
export const IDEA = 'idee';
export const REMINDER = 'rappel';
export const TODO = 'todo';

// Tags accepted at the start of a line (lowercase, without accents).
const ALIASES = {
    r: MEETING, reu: MEETING, reunion: MEETING,
    i: IDEA, idee: IDEA,
    p: REMINDER, pb: REMINDER, rappel: REMINDER, pensebete: REMINDER,
    t: TODO, todo: TODO,
};

/** Lowercase, accent-free text, used for tags lookup and search. */
export function normalize(text) {
    return String(text ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
}

export function typeFromTag(tag) {
    return ALIASES[normalize(tag)] ?? null;
}

export function typeInfo(value) {
    return TYPES.find((t) => t.value === value) ?? TYPES[1];
}

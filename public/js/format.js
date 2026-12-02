const HTML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** Escapes text for HTML content and attribute values. */
export function e(value) {
    return String(value ?? '').replace(/[&<>"']/g, (c) => HTML_ESCAPES[c]);
}

const dateTime = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const time = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' });
const longDay = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

/** "2 déc. 2026, 11:06" */
export const formatDateTime = (iso) => dateTime.format(new Date(iso));

/** "11:06" */
export const formatTime = (iso) => time.format(new Date(iso));

/** Local calendar day of an ISO timestamp: "2026-12-02". */
export function dayKey(iso) {
    const d = new Date(iso);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** "Mercredi 2 décembre 2026" from "2026-12-02". */
export function formatDay(key) {
    const [y, m, d] = key.split('-').map(Number);
    const text = longDay.format(new Date(y, m - 1, d));
    return text.charAt(0).toUpperCase() + text.slice(1);
}

export function plural(count, singular, pluralForm = `${singular}s`) {
    return `${count} ${count > 1 ? pluralForm : singular}`;
}

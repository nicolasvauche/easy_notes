// Outline icons, drawn inline so they take the text colour (currentColor) and work offline.
import { ICONS } from './icons.js';

/** An <svg> icon by name (see ICONS). Decorative: the text next to it carries the meaning. */
export function icon(name, className = '') {
    return `<svg class="icon${className ? ` ${className}` : ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${ICONS[name] ?? ''}</svg>`;
}

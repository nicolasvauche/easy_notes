// Markdown to safe HTML: marked renders, DOMPurify removes anything executable.
import { marked } from '../vendor/marked.esm.js';
import DOMPurify from '../vendor/purify.es.mjs';

// Notes are typed quickly: a single line break stays a line break. GFM adds task lists and tables.
marked.setOptions({ gfm: true, breaks: true });

DOMPurify.addHook('afterSanitizeAttributes', (node) => {
    if (node.tagName === 'A') {
        node.setAttribute('target', '_blank');
        node.setAttribute('rel', 'noopener noreferrer');
    }
});

export function renderMarkdown(text) {
    return DOMPurify.sanitize(marked.parse(String(text ?? '')));
}

// Release notes built from the Conventional Commits since the previous release.
// feat → "Nouveautés", fix → "Corrections", "!" or BREAKING CHANGE → "Important".
// Other types (chore, docs, test, refactor…) do not concern the user and are left out.
import { execFileSync } from 'node:child_process';

const HEADER = /^(\w+)(?:\([^)]*\))?(!)?:\s*(.+)$/;
const RECORD = '\x1e';
const FIELD = '\x1f';

const capitalize = (text) => text.charAt(0).toUpperCase() + text.slice(1);

/** Commits from `git log --format=%s%x1f%b%x1e`, as {type, breaking, text}. */
export function parseCommits(log) {
    return log.split(RECORD)
        .map((record) => record.trim())
        .filter(Boolean)
        .map((record) => {
            const [subject, body = ''] = record.split(FIELD);
            const match = subject.trim().match(HEADER);
            if (!match) return null;
            const [, type, bang, text] = match;
            return { type, breaking: Boolean(bang) || /^BREAKING[ -]CHANGE:/m.test(body), text: capitalize(text.trim()) };
        })
        .filter((commit) => commit && !(commit.type === 'chore' && /^Release\b|^\d+\.\d+\.\d+$/i.test(commit.text)));
}

/** patch, minor or major for these commits; null when nothing concerns the user. */
export function releaseLevel(commits) {
    if (commits.some((c) => c.breaking)) return 'major';
    if (commits.some((c) => c.type === 'feat')) return 'minor';
    if (commits.some((c) => c.type === 'fix')) return 'patch';
    return null;
}

export function makeEntry(version, commits, date = new Date()) {
    const pad = (n) => String(n).padStart(2, '0');
    return {
        version,
        date: `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`,
        breaking: commits.filter((c) => c.breaking).map((c) => c.text),
        features: commits.filter((c) => c.type === 'feat' && !c.breaking).map((c) => c.text),
        fixes: commits.filter((c) => c.type === 'fix' && !c.breaking).map((c) => c.text),
    };
}

/** Adds (or replaces) the entry of a version, newest first. */
export function addEntry(entries, entry) {
    return [entry, ...entries.filter((e) => e.version !== entry.version)];
}

export const SECTIONS = [
    ['breaking', 'Important'],
    ['features', 'Nouveautés'],
    ['fixes', 'Corrections'],
];

export function toMarkdown(entries) {
    const formatDate = (day) => new Date(`${day}T12:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
    const blocks = entries.map((entry) => {
        const sections = SECTIONS
            .filter(([key]) => entry[key]?.length)
            .map(([key, title]) => `### ${title}\n\n${entry[key].map((line) => `- ${line}`).join('\n')}`);
        return [`## ${entry.version} — ${formatDate(entry.date)}`, ...(sections.length ? sections : ['Corrections internes.'])].join('\n\n');
    });
    return `# Notes de version\n\nGénéré par \`npm version\` à partir des commits : ne pas modifier à la main.\n\n${blocks.join('\n\n')}\n`;
}

// ---------------------------------------------------------------- git

// stderr ignored: before the first release, "git describe" complains that there is no tag.
const git = (args, cwd) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();

/** The previous release tag (v1.2.0), or null before the first release. */
export function lastTag(cwd) {
    try {
        return git(['describe', '--tags', '--abbrev=0', '--match', 'v[0-9]*'], cwd);
    } catch {
        return null;
    }
}

/** Commits since the previous release. */
export function commitsSinceLastRelease(cwd) {
    const tag = lastTag(cwd);
    const range = tag ? [`${tag}..HEAD`] : [];
    return parseCommits(git(['log', '--format=%s%x1f%b%x1e', ...range], cwd));
}

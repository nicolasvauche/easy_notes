// npm run release → publishes a new version, choosing the level from the commits since the last one:
//   a breaking change ("feat!:" or BREAKING CHANGE) → major, a "feat:" → minor, a "fix:" → patch.
// The tests run first; then "npm version <level>" does the rest: package.json, release notes, commit, tag.
// (Not a "preversion" script: npm would also run it before every "npm run version".)
import { execSync } from 'node:child_process';
import { commitsSinceLastRelease, lastTag, releaseLevel } from './lib/changelog.mjs';
import { root } from './lib/env.mjs';

const commits = commitsSinceLastRelease(root);
const level = releaseLevel(commits);

if (!level) {
    console.log(`Rien à publier depuis ${lastTag(root) ?? 'le début'} : aucun commit feat ou fix.`);
} else {
    console.log(`${commits.length} commit(s) depuis ${lastTag(root) ?? 'le début'} → version ${level}`);
    execSync('npm test', { cwd: root, stdio: 'inherit' });
    execSync(`npm version ${level}`, { cwd: root, stdio: 'inherit' });
}

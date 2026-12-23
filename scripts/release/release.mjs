import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { runRelease } from './lib.mjs';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(SCRIPT_DIR, '..', '..');

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const appArg = args.find((a) => a.startsWith('--app='));
const targetApp = appArg ? appArg.slice('--app='.length) : 'all';

const summary = await runRelease({
  repoRoot: REPO_ROOT,
  targetApp,
  dryRun,
});

console.log(JSON.stringify(summary, null, 2));

if (process.env.GITHUB_OUTPUT) {
  const lines = [
    `has_changes=${summary.hasChanges ? 'true' : 'false'}`,
    `created_tags=${summary.createdTags.join(',')}`,
    `release_notes_files=${summary.releaseNotesFiles.join(',')}`,
  ];
  await fs.appendFile(process.env.GITHUB_OUTPUT, `${lines.join('\n')}\n`, 'utf8');
}

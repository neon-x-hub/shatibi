import path from 'path';
import { fileURLToPath } from 'url';
import { validateRepositoryNotifications } from './lib.mjs';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(SCRIPT_DIR, '..', '..');

const errors = await validateRepositoryNotifications(REPO_ROOT);
if (errors.length > 0) {
  console.error('Notification & release validation failed:');
  for (const err of errors) {
    console.error(` - ${err}`);
  }
  process.exit(1);
}

console.log('✓ notifications/notifications.json and .releases/pending/*.md are valid.');

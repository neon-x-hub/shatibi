import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { ALLOWED_APPS, ALLOWED_BUMPS } from './lib.mjs';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(SCRIPT_DIR, '..', '..');

const args = process.argv.slice(2);
const getOpt = (name, fallback) => {
  const match = args.find((a) => a.startsWith(`--${name}=`));
  return match ? match.slice(name.length + 3) : fallback;
};

const app = getOpt('app', 'web');
const bump = getOpt('bump', 'patch');
const notify = args.includes('--notify') || getOpt('notify', 'false') === 'true';
const slug = getOpt('slug', 'change').replace(/[^a-zA-Z0-9_-]+/g, '-');

if (!ALLOWED_APPS.includes(app)) {
  console.error(`Invalid --app=${app}. Allowed: ${ALLOWED_APPS.join(', ')}`);
  process.exit(1);
}
if (!ALLOWED_BUMPS.includes(bump)) {
  console.error(`Invalid --bump=${bump}. Allowed: ${ALLOWED_BUMPS.join(', ')}`);
  process.exit(1);
}

const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const filename = `${stamp}-${app}-${slug}.md`;
const outPath = path.join(REPO_ROOT, '.releases', 'pending', filename);
const targets =
  app === 'web' ? '[web, desktop]' : app === 'mobile' ? '[mobile]' : '[all]';

const content = `---
app: ${app}
bump: ${bump}
notify: ${notify}
kind: ${bump === 'none' ? 'announcement' : 'release'}
severity: ${bump === 'none' ? 'info' : 'update'}
targets: ${targets}
titleAr: "عنوان التحديث أو الإشعار"
bodyAr: "وصف موجز للتغييرات يظهر للمستخدمين داخل التطبيق."
---

- اكتب تفاصيل التغييرات هنا لتظهر في ملف CHANGELOG.md وملاحظات الإصدار.
`;

await fs.mkdir(path.dirname(outPath), { recursive: true });
await fs.writeFile(outPath, content, 'utf8');
console.log(`Created pending release entry: .releases/pending/${filename}`);

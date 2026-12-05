import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const IGNORE_DIRS = new Set([
  '.git',
  'node_modules',
  '.next',
  'dist',
  '.turbo',
  'coverage',
  'others',
  'playwright-report',
  'test-results',
  'portfolio-production-blueprint-v2',
]);

const TEXT_EXTS = new Set([
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.json',
  '.yml',
  '.yaml',
  '.env',
  '.example',
  '.sql',
  '.md',
  '.html',
  '.css',
  '.toml',
]);

const SECRET_PATTERNS = [
  { name: 'Private Key Header', regex: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/ },
  { name: 'Supabase Secret Key', regex: /sb_secret_[A-Za-z0-9_-]{12,}/ },
  { name: 'Resend API Key', regex: /\bre_[A-Za-z0-9_]{16,}/ },
  { name: 'Resend Webhook Secret', regex: /\bwhsec_[A-Za-z0-9+/=_-]{12,}/ },
  {
    name: 'Server secret leaked in browser env prefix',
    regex:
      /(?:NEXT_PUBLIC_|VITE_)[A-Z0-9_]*(?:SECRET_KEY|SERVICE_ROLE|RESEND_API_KEY|HMAC_KEY|ENCRYPTION_KEY|R2_SECRET|CLIENT_SECRET)/,
  },
];

const findings = [];

function isGitIgnoredEnvFile(relPath, fileName) {
  if (!fileName.startsWith('.env') || fileName.endsWith('.example')) return false;
  const res = spawnSync('git', ['check-ignore', '-q', relPath], { stdio: 'ignore' });
  return res.status === 0;
}

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (IGNORE_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full);
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name).toLowerCase();
      if (!TEXT_EXTS.has(ext) && !entry.name.startsWith('.env')) continue;
      if (full === path.join(ROOT, 'scripts', 'secret-scan.mjs')) continue;
      const rel = path.relative(ROOT, full);
      const ignoredLocalEnv = isGitIgnoredEnvFile(rel, entry.name);
      const content = fs.readFileSync(full, 'utf8');
      const lines = content.split(/\r?\n/);
      lines.forEach((line, idx) => {
        if (line.includes('replace_me') || line.includes('replace-with-')) return;
        for (const rule of SECRET_PATTERNS) {
          if (ignoredLocalEnv && rule.name !== 'Server secret leaked in browser env prefix') {
            continue;
          }
          if (rule.regex.test(line)) {
            findings.push({
              file: rel,
              line: idx + 1,
              rule: rule.name,
            });
          }
        }
      });
    }
  }
}

walk(ROOT);

if (findings.length > 0) {
  console.error('Secret scan failed with findings:');
  for (const f of findings) {
    console.error(` - ${f.file}:${f.line} [${f.rule}]`);
  }
  process.exit(1);
}

console.log('Secret scan passed: 0 findings.');

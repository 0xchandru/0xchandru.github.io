import { spawnSync } from 'node:child_process';

const action = process.argv[2];
const args = process.argv.slice(3);

if (action === 'reset') {
  if (args.includes('--linked') || args.some((a) => a.startsWith('--db-url'))) {
    console.error('Refusing to run db:reset against a remote or linked database.');
    process.exit(1);
  }
  const result = spawnSync('npx', ['supabase', 'db', 'reset', ...args], {
    stdio: 'inherit',
    shell: true,
  });
  process.exit(result.status ?? 1);
}

if (action === 'push') {
  const targetArg = args.find((a) => a.startsWith('--target='));
  const target = targetArg?.split('=')[1];
  if (!target || !['staging', 'production'].includes(target)) {
    console.error(
      'db:push requires explicit --target=staging or --target=production (and --confirm-production for prod).',
    );
    process.exit(1);
  }
  if (target === 'production' && !args.includes('--confirm-production')) {
    console.error('Refusing to push to production without --confirm-production.');
    process.exit(1);
  }
  const passThrough = args.filter(
    (a) => !a.startsWith('--target=') && a !== '--confirm-production',
  );
  const result = spawnSync('npx', ['supabase', 'db', 'push', ...passThrough], {
    stdio: 'inherit',
    shell: true,
  });
  process.exit(result.status ?? 1);
}

console.error(`Unknown db-guard action: ${action ?? '(none)'}`);
process.exit(1);

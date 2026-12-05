import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const ROOT = process.cwd();
const TEST_DB = 'portfolio_phase2_test';
const PG_USER = process.env.PGUSER || 'postgres';
const PG_HOST = process.env.PGHOST || '127.0.0.1';
const PG_PORT = process.env.PGPORT || '5432';

function runPsql(args) {
  const result = spawnSync(
    'psql',
    ['-U', PG_USER, '-h', PG_HOST, '-p', PG_PORT, '-v', 'ON_ERROR_STOP=1', ...args],
    {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );
  if (result.status !== 0) {
    console.error(result.stdout);
    console.error(result.stderr);
    throw new Error(`psql failed with exit code ${result.status}`);
  }
  return result.stdout;
}

function listSqlFiles(dir) {
  return fs
    .readdirSync(dir)
    .filter((name) => name.endsWith('.sql'))
    .sort()
    .map((name) => path.join(dir, name));
}

try {
  console.log(`Recreating fresh local test database "${TEST_DB}"...`);
  runPsql(['-d', 'postgres', '-c', `DROP DATABASE IF EXISTS ${TEST_DB} WITH (FORCE);`]);
  runPsql(['-d', 'postgres', '-c', `CREATE DATABASE ${TEST_DB};`]);

  const migrations = listSqlFiles(path.join(ROOT, 'supabase', 'migrations'));
  for (const file of migrations) {
    console.log(`Applying migration: ${path.relative(ROOT, file)}`);
    runPsql(['-d', TEST_DB, '-f', file]);
  }

  const seeds = listSqlFiles(path.join(ROOT, 'supabase', 'seeds'));
  for (let pass = 1; pass <= 2; pass++) {
    for (const file of seeds) {
      console.log(`Applying seed (pass ${pass}): ${path.relative(ROOT, file)}`);
      runPsql(['-d', TEST_DB, '-f', file]);
    }
  }

  const tests = [
    ...listSqlFiles(path.join(ROOT, 'supabase', 'tests', 'migrations')),
    ...listSqlFiles(path.join(ROOT, 'supabase', 'tests', 'rls')),
  ];
  for (const file of tests) {
    console.log(`Running DB test: ${path.relative(ROOT, file)}`);
    runPsql(['-d', TEST_DB, '-f', file]);
  }

  console.log(
    `Database verification passed (${migrations.length} migrations, ${seeds.length} repeatable seeds, ${tests.length} test suites).`,
  );
} finally {
  try {
    runPsql(['-d', 'postgres', '-c', `DROP DATABASE IF EXISTS ${TEST_DB} WITH (FORCE);`]);
  } catch {
    // Ignore cleanup errors
  }
}

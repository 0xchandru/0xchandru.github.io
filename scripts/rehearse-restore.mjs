import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const ROOT = process.cwd();
const PG_USER = process.env.PGUSER || 'postgres';
const PG_HOST = process.env.PGHOST || '127.0.0.1';
const PG_PORT = process.env.PGPORT || '5432';
const SRC_DB = `portfolio_rehearse_src_${process.pid}`;
const DST_DB = `portfolio_rehearse_dst_${process.pid}`;
const DUMP_FILE = path.join(os.tmpdir(), `portfolio_rehearsal_${process.pid}.sql`);

function runBin(bin, args) {
  const res = spawnSync(bin, args, { encoding: 'utf8' });
  if (res.status !== 0) {
    throw new Error(`${bin} ${args.join(' ')} failed:\n${res.stdout}\n${res.stderr}`);
  }
  return res.stdout.trim();
}

function runPsql(db, args) {
  return runBin('psql', [
    '-U',
    PG_USER,
    '-h',
    PG_HOST,
    '-p',
    PG_PORT,
    '-v',
    'ON_ERROR_STOP=1',
    '-d',
    db,
    ...args,
  ]);
}

function listSql(dir) {
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.sql'))
    .sort()
    .map((f) => path.join(dir, f));
}

try {
  console.log('1. Provisioning source rehearsal database:', SRC_DB);
  runPsql('postgres', ['-c', `DROP DATABASE IF EXISTS "${SRC_DB}" WITH (FORCE);`]);
  runPsql('postgres', ['-c', `CREATE DATABASE "${SRC_DB}";`]);
  runPsql('postgres', ['-c', `DROP DATABASE IF EXISTS "${DST_DB}" WITH (FORCE);`]);
  runPsql('postgres', ['-c', `CREATE DATABASE "${DST_DB}";`]);

  for (const file of listSql(path.join(ROOT, 'supabase', 'migrations'))) {
    runPsql(SRC_DB, ['-f', file]);
  }
  for (const file of listSql(path.join(ROOT, 'supabase', 'seeds'))) {
    runPsql(SRC_DB, ['-f', file]);
  }

  // Insert realistic transactional state (allowlist + synthetic enquiry)
  runPsql(SRC_DB, [
    '-c',
    `INSERT INTO public.admin_allowlist (auth_user_id, verified_email, display_name, is_active)
     VALUES ('0fb82007-d743-4493-8a21-6ee862a773e9', 'chandraprakash.codes@gmail.com', 'Chandraprakash C', true)
     ON CONFLICT DO NOTHING;`,
  ]);
  runPsql(SRC_DB, [
    '-c',
    `INSERT INTO public.contact_enquiries (name, email, purpose, message)
     VALUES ('Restore Verification', 'verify@example.com', 'Verification', 'Ensuring pg_dump and restore preserve rows.');`,
  ]);

  console.log('2. Taking logical PostgreSQL backup via pg_dump...');
  runBin('pg_dump', [
    '-U',
    PG_USER,
    '-h',
    PG_HOST,
    '-p',
    PG_PORT,
    '--no-owner',
    '--no-privileges',
    '-f',
    DUMP_FILE,
    SRC_DB,
  ]);
  const dumpBytes = fs.statSync(DUMP_FILE).size;
  console.log(`   Backup written: ${DUMP_FILE} (${dumpBytes} bytes)`);

  console.log('3. Restoring backup into clean target database:', DST_DB);
  runPsql(DST_DB, ['-f', DUMP_FILE]);

  console.log('4. Verifying row counts, RLS enforcement, and app_private RPCs post-restore...');
  const srcCounts = runPsql(SRC_DB, [
    '-t',
    '-A',
    '-c',
    `SELECT (SELECT count(*) FROM public.projects) || ':' ||
            (SELECT count(*) FROM public.certifications) || ':' ||
            (SELECT count(*) FROM public.contact_enquiries) || ':' ||
            (SELECT count(*) FROM public.admin_allowlist) || ':' ||
            (SELECT count(*) FROM pg_tables WHERE schemaname IN ('public','app_private') AND rowsecurity = false);`,
  ]);
  const dstCounts = runPsql(DST_DB, [
    '-t',
    '-A',
    '-c',
    `SELECT (SELECT count(*) FROM public.projects) || ':' ||
            (SELECT count(*) FROM public.certifications) || ':' ||
            (SELECT count(*) FROM public.contact_enquiries) || ':' ||
            (SELECT count(*) FROM public.admin_allowlist) || ':' ||
            (SELECT count(*) FROM pg_tables WHERE schemaname IN ('public','app_private') AND rowsecurity = false);`,
  ]);

  if (srcCounts !== dstCounts || !dstCounts.endsWith(':0')) {
    throw new Error(`Restore mismatch! src=${srcCounts}, dst=${dstCounts}`);
  }

  runPsql(DST_DB, ['-c', `SELECT * FROM app_private.claim_outbox_events('rehearsal', 1, 5);`]);
  console.log(
    `Restore rehearsal PASSED: src=${srcCounts}, dst=${dstCounts} (all RLS enabled, zero unprotected tables).`,
  );
} finally {
  if (fs.existsSync(DUMP_FILE)) fs.unlinkSync(DUMP_FILE);
  try {
    runPsql('postgres', ['-c', `DROP DATABASE IF EXISTS "${SRC_DB}" WITH (FORCE);`]);
    runPsql('postgres', ['-c', `DROP DATABASE IF EXISTS "${DST_DB}" WITH (FORCE);`]);
  } catch {
    // ignore cleanup failures
  }
}

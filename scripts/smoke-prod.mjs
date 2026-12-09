import dns from 'node:dns/promises';

function argValue(prefix, fallback) {
  const found = process.argv.find((a) => a.startsWith(prefix));
  return found ? found.slice(prefix.length).replace(/\/+$/, '') : fallback;
}

const WEB_URL = argValue('--web=', process.env.SMOKE_WEB_URL || 'https://chandraprakash.me');
const ADMIN_URL = argValue(
  '--admin=',
  process.env.SMOKE_ADMIN_URL || 'https://admin.chandraprakash.me',
);
const API_URL = argValue('--api=', process.env.SMOKE_API_URL || 'https://api.chandraprakash.me');

const checks = [];
function record(name, ok, detail = '') {
  checks.push({ name, ok, detail });
  const badge = ok ? 'PASS' : 'WARN/FAIL';
  console.log(`[${badge}] ${name}${detail ? ` — ${detail}` : ''}`);
}

async function resolveHost(host) {
  try {
    const res = await dns.lookup(host, { all: true });
    return res.map((r) => r.address).join(', ');
  } catch {
    return null;
  }
}

async function fetchCheck(url, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 45000);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    const text = await res.text();
    return { ok: true, status: res.status, headers: res.headers, text };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      headers: new Headers(),
      text: err instanceof Error ? err.message : 'fetch error',
    };
  } finally {
    clearTimeout(timer);
  }
}

async function main() {
  console.log(
    `Running smoke checks against:\n  Web:   ${WEB_URL}\n  Admin: ${ADMIN_URL}\n  API:   ${API_URL}\n`,
  );

  for (const host of [
    new URL(WEB_URL).hostname,
    new URL(ADMIN_URL).hostname,
    new URL(API_URL).hostname,
    'api.chandraprakash.me',
    'media.chandraprakash.me',
  ]) {
    const ip = await resolveHost(host);
    record(`DNS ${host}`, Boolean(ip), ip || 'NXDOMAIN / pending DNS');
  }

  // API checks
  const rootApi = await fetchCheck(`${API_URL}/`);
  record('API GET /', rootApi.ok && rootApi.status === 200, `HTTP ${rootApi.status}`);

  const readyApi = await fetchCheck(`${API_URL}/v1/ready`);
  let readyJson = {};
  try {
    readyJson = JSON.parse(readyApi.text);
  } catch {
    readyJson = {};
  }
  record(
    'API GET /v1/ready',
    readyApi.ok && readyApi.status === 200 && readyJson?.data?.database === 'ok',
    readyApi.ok ? JSON.stringify(readyJson?.data ?? {}) : readyApi.text,
  );
  record(
    'API security headers (nosniff & no x-powered-by)',
    readyApi.headers.get('x-content-type-options') === 'nosniff' &&
      !readyApi.headers.get('x-powered-by'),
    `nosniff=${readyApi.headers.get('x-content-type-options')}, poweredBy=${readyApi.headers.get('x-powered-by')}`,
  );

  const pubProjects = await fetchCheck(`${API_URL}/v1/public/projects`);
  const hasDraftLeak =
    pubProjects.text.includes('"threatlens"') || pubProjects.text.includes('"soc-home-lab"');
  record(
    'API GET /v1/public/projects (draft isolation)',
    pubProjects.ok && pubProjects.status === 200 && !hasDraftLeak,
    `HTTP ${pubProjects.status}, draftLeak=${hasDraftLeak}`,
  );

  const anonAdmin = await fetchCheck(`${API_URL}/v1/admin/overview`);
  record(
    'API GET /v1/admin/overview fails closed (401 + no-store)',
    anonAdmin.ok &&
      anonAdmin.status === 401 &&
      (anonAdmin.headers.get('cache-control') || '').includes('no-store'),
    `HTTP ${anonAdmin.status}, cache=${anonAdmin.headers.get('cache-control')}`,
  );

  const corsPreflight = await fetchCheck(`${API_URL}/v1/auth/login`, {
    method: 'OPTIONS',
    headers: {
      Origin: ADMIN_URL,
      'Access-Control-Request-Method': 'POST',
    },
  });
  record(
    `API CORS preflight for ${ADMIN_URL}`,
    corsPreflight.ok &&
      corsPreflight.headers.get('access-control-allow-origin') === ADMIN_URL &&
      corsPreflight.headers.get('access-control-allow-credentials') === 'true',
    `acao=${corsPreflight.headers.get('access-control-allow-origin')}, acac=${corsPreflight.headers.get('access-control-allow-credentials')}`,
  );

  const forgedWh = await fetchCheck(`${API_URL}/v1/webhooks/resend`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'email.delivered' }),
  });
  record(
    'API POST /v1/webhooks/resend rejects unsigned (403)',
    forgedWh.ok && forgedWh.status === 403,
    `HTTP ${forgedWh.status}`,
  );

  // Web checks
  for (const path of [
    '/',
    '/robots.txt',
    '/sitemap.xml',
    '/llms.txt',
    '/feed.xml',
    '/BingSiteAuth.xml',
    '/privacy',
    '/accessibility',
    '/.well-known/security.txt',
  ]) {
    const r = await fetchCheck(`${WEB_URL}${path}`);
    record(`Web GET ${path}`, r.ok && r.status === 200, `HTTP ${r.status}`);
  }

  // Admin checks
  const adminHome = await fetchCheck(`${ADMIN_URL}/`);
  const secretLeak = /(sb_secret_|re_[A-Za-z0-9_]{12,}|GOCSPX-|whsec_)/.test(adminHome.text);
  record(
    'Admin GET / (200 & zero secret tokens in HTML)',
    adminHome.ok && adminHome.status === 200 && !secretLeak,
    `HTTP ${adminHome.status}, secretLeak=${secretLeak}`,
  );

  const failed = checks.filter((c) => !c.ok).length;
  console.log(`\nSummary: ${checks.length - failed}/${checks.length} passed.`);
  if (failed > 0 && process.argv.includes('--strict')) {
    process.exitCode = 1;
  }
}

void main();

// Never log a URL, driver exception, or credential. Validate the migration target
// before allowing migrations to run against a Supabase session pooler.
const { PrismaClient } = require('@prisma/client');
const { spawnSync } = require('node:child_process');

const { readdirSync } = require('node:fs');
const { X509Certificate } = require('node:crypto');

async function checkCertificate() {
  if (process.env.NEXT_PRIVATE_SIGNING_TRANSPORT?.trim() !== 'local') {
    console.warn('Certificate check: expected local transport');
    return;
  }
  process.env.NEXT_PRIVATE_SIGNING_TRANSPORT = 'local';
  const input = (process.env.NEXT_PRIVATE_SIGNING_LOCAL_FILE_CONTENTS || '').trim();
  if (!input) {
    console.warn('Certificate check: missing certificate data');
    return;
  }
  // Accept line wrapping from the clipboard or a JSON-escaped environment file.
  const encoded = input.replace(/^(['"])([\s\S]*)\1$/, '$2')
    .replace(/\\r|\\n|\s/g, '').replace(/-/g, '+').replace(/_/g, '/');
  let bytes = Buffer.from(encoded, 'base64');
  if (bytes.toString('base64').replace(/=+$/, '') !== encoded.replace(/=+$/, '')) {
    console.warn('Certificate check: malformed base64 text');
    return;
  }
  // Handle a base64 string that was encoded a second time.
  if (bytes.subarray(0, 3).toString() === 'MII') {
    bytes = Buffer.from(bytes.toString('ascii'), 'base64');
  }
  if (bytes.length < 4 || bytes[0] !== 0x30) {
    console.warn('Certificate check: decoded data is not an ASN1 bundle');
    return;
  }
  // Report truncation separately. Let the PKCS12 parser handle BER and
  // other valid encodings rather than assuming a two-byte length header.
  const lengthBytes = bytes[1] - 128;
  if (lengthBytes > 0 && lengthBytes <= 4 &&
      (bytes.length < 2 + lengthBytes || bytes.readUIntBE(2, lengthBytes) > bytes.length - 2 - lengthBytes)) {
    console.warn('Certificate check: PKCS12 bundle truncated');
    return;
  }
  process.env.NEXT_PRIVATE_SIGNING_LOCAL_FILE_CONTENTS = bytes.toString('base64');
  const pass = process.env.NEXT_PRIVATE_SIGNING_PASSPHRASE || '';
  try {
    const { P12Signer } = await import('@libpdf/core');
    const signer = await P12Signer.create(bytes, pass, { buildChain: false });
    const cert = new X509Certificate(Buffer.from(signer.certificate));
    const now = Date.now();
    console.info(now >= Date.parse(cert.validFrom) && now <= Date.parse(cert.validTo)
      ? 'Certificate check: local signer ready' : 'Certificate check: outside validity period');
  } catch {
    const check = spawnSync('openssl', ['pkcs12', '-noout', '-passin', 'env:P12_PASS'], {
      input: bytes, env: { PATH: process.env.PATH, P12_PASS: pass },
    });
    if (check.status === 0) {
      console.warn('Certificate check: OpenSSL accepted bundle but signer failed');
    } else if (/mac verify error/i.test(String(check.stderr))) {
      console.warn('Certificate check: PKCS12 password verification failed');
    } else {
      console.warn('Certificate check: cannot open PKCS12');
    }
  }
}

async function start() {
  let target;
  for (const key of ['NEXT_PRIVATE_DATABASE_URL', 'NEXT_PRIVATE_DIRECT_DATABASE_URL']) {
    const input = process.env[key]?.trim().replace(/^(['"])(.*)\1$/, '$2');
    let url;
    try {
      url = new URL(input);
    } catch {
      throw new Error(key + ' invalid URI');
    }
    if (!['postgres:', 'postgresql:'].includes(url.protocol) || !url.password || !url.username) {
      throw new Error(key + ' missing database credentials or protocol');
    }
    if (url.hash || /[\r\n]/.test(input) || /\[YOUR[-_]PASSWORD\]/i.test(input)) {
      throw new Error(key + ' check percent encoding and placeholders');
    }
    if (url.hostname.endsWith('.pooler.supabase.com') &&
        (url.port !== '5432' || !url.username.startsWith('postgres.') || url.pathname !== '/postgres')) {
      throw new Error(key + ' expected a session pooler URI');
    }
    const destination = [url.hostname, url.port, url.username, url.pathname, url.searchParams.get('schema')].join('|');
    if (target && target !== destination) {
      throw new Error('Database destinations differ');
    }
    target = destination;
    if (url.hostname.endsWith('.pooler.supabase.com')) {
      url.searchParams.set('sslmode', 'require');
      if (key === 'NEXT_PRIVATE_DATABASE_URL') {
        // A Supabase session URI is the single source for migrations and
        // application access. Preserve it before selecting the web pool.
        const session = new URL(url.href);
        session.searchParams.delete('pgbouncer');
        process.env.NEXT_PRIVATE_DIRECT_DATABASE_URL = session.href;

        // Keep the single daemon on the session endpoint. Short-lived web
        // instances share the transaction pool and retire idle sockets quickly.
        const worker = process.env.LOCAL_JOB_ROLE === 'worker';
        if (!worker) {
          url.port = '6543';
          url.searchParams.set('pgbouncer', 'true');
          url.searchParams.set('max_idle_connection_lifetime', '10');
        }
        url.searchParams.set('connection_limit', worker ? '2' : '1');
      }
    }
    process.env[key] = url.href;
  }

  // Avoid a session pool connection and Prisma CLI on every cold start.
  const db = new PrismaClient({ log: [] });
  try {
    const tables = await db.$queryRaw`SELECT to_regclass('_prisma_migrations') IS NOT NULL AS present`;
    if (tables[0].present) {
      const rows = await db.$queryRaw`SELECT migration_name, finished_at FROM "_prisma_migrations" WHERE rolled_back_at IS NULL`;
      if (rows.some(row => !row.finished_at)) {
        throw new Error('Database migration incomplete');
      }
      const applied = new Set(rows.map(row => row.migration_name));
      const expected = readdirSync('../../packages/prisma/migrations', { withFileTypes: true })
        .filter(entry => entry.isDirectory());
      if (expected.length && expected.every(entry => applied.has(entry.name))) {
        console.log('Database migrations verified');
        return;
      }
    }
  } catch (error) {
    if (error.message === 'Database migration incomplete') {
      throw error;
    }
    const code = error.errorCode || error.code;
    throw new Error('Database connection failed ' + (/^P\d{4}$/.test(code) ? code : 'driver'));
  } finally {
    await db.$disconnect();
  }
  const result = spawnSync('../../node_modules/.bin/prisma',
    ['migrate', 'deploy', '--schema', '../../packages/prisma/schema.prisma'],
    { encoding: 'utf8' });
  if (result.status !== 0) {
    const code = result.stderr?.match(/\bP\d{4}\b/)?.[0];
    console.error('Migration failed', code || result.signal || result.status);
    process.exit(1);
  }
  console.log('Database migrations succeeded');
}

start().then(checkCertificate).then(() => {
  process.execve(process.execPath, ['node', 'build/server/main.js'], { ...process.env, HOSTNAME: '0.0.0.0' });
}).catch((error) => {
  const message = String(error.message);
  console.error(/^(NEXT_PRIVATE_(DIRECT_)?DATABASE_URL |Database )[a-zA-Z0-9 ]+$/.test(message)
    ? message : 'Database startup failed');
  process.exit(1);
});

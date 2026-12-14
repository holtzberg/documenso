// Never log a URL, driver exception, or credential. Test both connections
// before allowing migrations to run against a Supabase session pooler.
const { PrismaClient } = require('@prisma/client');
const { spawnSync } = require('node:child_process');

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
    process.env[key] = url.href;
    const db = new PrismaClient({ datasourceUrl: url.href, log: [] });
    try {
      await db.$queryRawUnsafe('SELECT 1');
    } catch (error) {
      const code = error.errorCode || error.code;
      throw new Error(key + ' connection failed ' + (/^P\d{4}$/.test(code) ? code : 'driver'));
    } finally {
      await db.$disconnect();
    }
    console.log(key + ' connection passed');
  }
}

start().then(() => {
  const result = spawnSync('../../node_modules/.bin/prisma',
    ['migrate', 'deploy', '--schema', '../../packages/prisma/schema.prisma'],
    { encoding: 'utf8' });
  if (result.status !== 0) {
    const code = result.stderr?.match(/\bP\d{4}\b/)?.[0];
    console.error('Migration failed', code || result.signal || result.status);
    process.exit(1);
  }
  console.log('Database migrations succeeded');
  process.execve(process.execPath, ['node', 'build/server/main.js'], { ...process.env, HOSTNAME: '0.0.0.0' });
}).catch((error) => {
  const message = String(error.message);
  console.error(/^(NEXT_PRIVATE_(DIRECT_)?DATABASE_URL |Database destinations differ)[a-zA-Z0-9 ]+$/.test(message)
    ? message : 'Database startup failed');
  process.exit(1);
});

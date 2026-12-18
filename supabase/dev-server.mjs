// A stand-in for Supabase on this computer, for testing sync and roles without an account.
// It runs schema.sql on an in-memory Postgres (pglite) and answers only the endpoints cloud.js uses.
// Run: PGLITE=<path to pglite dist/index.js> node supabase/dev-server.mjs  → http://localhost:8793 (data is lost on exit)
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
const { PGlite } = await import(process.env.PGLITE);

const db = new PGlite();
await db.exec(`
  create role anon; create role authenticated;
  create schema auth; create table auth.users (id uuid primary key, email text unique, password text);
  create function auth.jwt() returns jsonb language sql stable as $$ select nullif(current_setting('request.jwt.claims', true), '')::jsonb $$;
  create function auth.uid() returns uuid language sql stable as $$ select (auth.jwt() ->> 'sub')::uuid $$;
  create schema storage; create table storage.buckets (id text primary key, name text, public boolean);
  create table storage.objects (bucket_id text, name text primary key, body bytea, type text);
  alter table storage.objects enable row level security;
  grant usage on schema auth, storage, public to authenticated; grant all on storage.objects to authenticated;`);
await db.exec(readFileSync(new URL('schema.sql', import.meta.url), 'utf8'));
await db.exec('grant all on public.clinics, public.members, public.records to authenticated;');

let queue = Promise.resolve();
const as = (uid, email, sql, params = []) => (queue = queue.catch(() => {}).then(async () => {
  await db.query("select set_config('request.jwt.claims', $1, false)", [JSON.stringify({ sub: uid, email })]);
  await db.exec('set role authenticated');
  try { return (await db.query(sql, params)).rows; } finally { await db.exec('reset role'); }
}));
const sys = (sql, params) => (queue = queue.catch(() => {}).then(() => db.query(sql, params).then(r => r.rows)));

const session = u => ({ access_token: `tok.${u.id}.${u.email}`, refresh_token: `tok.${u.id}.${u.email}`, expires_in: 3600, user: { id: u.id, email: u.email } });
const body = req => new Promise(r => { const c = []; req.on('data', d => c.push(d)); req.on('end', () => r(Buffer.concat(c))); });

createServer(async (req, res) => {
  const H = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' };
  const send = (code, data, type = 'application/json') => { res.writeHead(code, { ...H, 'Content-Type': type }); res.end(type === 'application/json' ? JSON.stringify(data) : data); };
  if (req.method === 'OPTIONS') return send(204, '', 'text/plain');
  const url = new URL(req.url, 'http://x'), raw = await body(req);
  const json = () => JSON.parse(raw.toString() || '{}');
  const [, uid, ...em] = (req.headers.authorization || '').replace('Bearer ', '').split('.'), email = em.join('.');
  const q = (sql, p) => as(uid, email, sql, p);
  try {
    if (url.pathname === '/auth/v1/signup') {
      const { email: e, password } = json();
      if (password.length < 8) return send(422, { msg: 'Password should be at least 8 characters' });
      if ((await sys('select 1 from auth.users where email = $1', [e])).length) return send(422, { msg: 'User already registered' });
      const id = randomUUID(); await sys('insert into auth.users values ($1, $2, $3)', [id, e, password]);
      return send(200, session({ id, email: e }));
    }
    if (url.pathname === '/auth/v1/token') {
      const b = json();
      if (b.refresh_token) { const [, id, ...e] = b.refresh_token.split('.'); return send(200, session({ id, email: e.join('.') })); }
      const [u] = await sys('select id, email from auth.users where email = $1 and password = $2', [b.email, b.password]);
      return u ? send(200, session(u)) : send(400, { error_description: 'Invalid login credentials' });
    }
    if (url.pathname === '/auth/v1/logout') return send(204, '', 'text/plain');
    if (!uid) return send(401, { message: 'no token' });
    const fn = url.pathname.match(/^\/rest\/v1\/rpc\/(\w+)$/)?.[1];
    if (fn) {
      const args = json(), names = Object.keys(args);
      const [row] = await q(`select ${fn}(${names.map((n, i) => `${n} => $${i + 1}`).join(', ')}) as r`, Object.values(args));
      return send(200, row.r ?? null);
    }
    if (url.pathname === '/rest/v1/members') {
      if (url.searchParams.get('select').includes('clinics'))
        return send(200, (await q('select m.role, m.clinic_id, c.name from members m join clinics c on c.id = m.clinic_id where m.user_id = auth.uid()'))
          .map(r => ({ role: r.role, clinic_id: r.clinic_id, clinics: { name: r.name } })));
      const uidf = url.searchParams.get('user_id')?.slice(3);
      return send(200, await q(`select user_id, email, role from members where clinic_id = $1 ${uidf ? 'and user_id = $2' : ''} order by email`,
        [url.searchParams.get('clinic_id').slice(3), ...(uidf ? [uidf] : [])]));
    }
    if (url.pathname === '/rest/v1/records' && req.method === 'GET') {
      const rows = await q(`select kind, id, data, deleted, to_char(updated_at at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.US"+00:00"') updated_at
        from records where clinic_id = $1 and updated_at > $2 order by updated_at limit $3`,
        [url.searchParams.get('clinic_id').slice(3), url.searchParams.get('updated_at').slice(3), +url.searchParams.get('limit')]);
      return send(200, rows);
    }
    if (url.pathname === '/rest/v1/records' && req.method === 'POST') {
      const ignore = (req.headers.prefer || '').includes('ignore-duplicates');
      for (const r of json()) await q(`insert into records (clinic_id, kind, id, data, deleted) values ($1, $2, $3, $4, $5)
        on conflict (clinic_id, kind, id) do ${ignore ? 'nothing' : 'update set data = excluded.data, deleted = excluded.deleted'}`, [r.clinic_id, r.kind, r.id, r.data, r.deleted]);
      return send(201, '', 'text/plain');
    }
    let m = url.pathname.match(/^\/storage\/v1\/object\/images\/(.+)$/);
    if (m && req.method === 'POST') { await q("insert into storage.objects values ('images', $1, $2, $3)", [m[1], raw, req.headers['content-type']]); return send(200, { Key: m[1] }); }
    if (m && req.method === 'DELETE') { const n = await q('delete from storage.objects where name = $1 returning name', [m[1]]); return n.length ? send(200, [{ name: m[1] }]) : send(400, { message: 'Object not found' }); }
    m = url.pathname.match(/^\/storage\/v1\/object\/authenticated\/images\/(.+)$/);
    if (m) { const [o] = await q('select body, type from storage.objects where name = $1', [m[1]]); return o ? send(200, Buffer.from(o.body), o.type) : send(400, { message: 'Object not found' }); }
    send(404, { message: 'not in dev server' });
  } catch (e) { send(e.message.includes('duplicate key') ? 409 : 400, { message: e.message }); }
}).listen(8793, () => console.log('dev supabase on http://localhost:8793'));

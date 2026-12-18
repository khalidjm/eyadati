// Checks schema.sql permissions on a throwaway Postgres in memory (no Supabase needed).
// Run: (cd <any temp folder> && npm i @electric-sql/pglite) then PGLITE=<that folder>/node_modules/@electric-sql/pglite/dist/index.js node supabase/rls-test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const { PGlite } = await import(process.env.PGLITE);

const db = new PGlite();
// Minimal stand-ins for what Supabase provides.
await db.exec(`
  create role anon; create role authenticated;
  create schema auth; create table auth.users (id uuid primary key, email text);
  create function auth.jwt() returns jsonb language sql stable as $$ select nullif(current_setting('request.jwt.claims', true), '')::jsonb $$;
  create function auth.uid() returns uuid language sql stable as $$ select (auth.jwt() ->> 'sub')::uuid $$;
  create schema storage; create table storage.buckets (id text primary key, name text, public boolean);
  create table storage.objects (bucket_id text, name text);
  alter table storage.objects enable row level security;
  grant usage on schema auth, storage, public to authenticated;
  grant select on auth.users to postgres;
  grant all on storage.objects to authenticated;
`);
await db.exec(readFileSync(new URL('schema.sql', import.meta.url), 'utf8'));
await db.exec(readFileSync(new URL('schema.sql', import.meta.url), 'utf8')); // runs twice without error
await db.exec('grant all on public.clinics, public.members, public.records to authenticated;');

const U = { owner: 'a0000000-0000-0000-0000-000000000001', doc: 'a0000000-0000-0000-0000-000000000002',
  rec: 'a0000000-0000-0000-0000-000000000003', other: 'a0000000-0000-0000-0000-000000000004' };
for (const [k, id] of Object.entries(U)) await db.query('insert into auth.users values ($1, $2)', [id, `${k}@x.iq`]);

async function as(who, sql, params = []) {
  await db.exec(`reset role; select set_config('request.jwt.claims', '${JSON.stringify({ sub: U[who], email: `${who}@x.iq` })}', false); set role authenticated;`);
  try { return (await db.query(sql, params)).rows; } finally { await db.exec('reset role;'); }
}
const fails = async (p, msg) => assert.rejects(p, undefined, msg);
const put = (who, c, kind, id, data = {}) => as(who, `insert into records (clinic_id, kind, id, data) values ($1, $2, $3, $4)
  on conflict (clinic_id, kind, id) do update set data = excluded.data, deleted = excluded.deleted`, [c, kind, id, data]);
const kinds = async (who, c) => (await as(who, 'select kind from records where clinic_id = $1 order by kind', [c])).map(r => r.kind);

const [{ create_clinic: c }] = await as('owner', "select create_clinic('عيادة الجادرية')");
await fails(as('other', "select create_clinic('عيادة غريبة')"), 'a stranger who signed up cannot create clinics');
const [{ create_clinic: c2 }] = await as('owner', "select create_clinic('فرع ثاني')");
assert.ok(c2, 'an admin may open another clinic');
await as('owner', "select set_member($1, 'DOC@x.iq', 'doctor')", [c]);
await as('owner', "select set_member($1, 'rec@x.iq', 'reception')", [c]);
await fails(as('owner', "select set_member($1, 'nobody@x.iq', 'doctor')", [c]), 'unknown email');
await fails(as('doc', "select set_member($1, 'other@x.iq', 'admin')", [c]), 'doctor cannot add staff');
await fails(as('owner', "select set_member($1, 'owner@x.iq', 'doctor')", [c]), 'admin cannot demote self');

for (const k of ['settings', 'patients', 'cases', 'notes', 'images', 'log']) await put('owner', c, k, '1');
assert.deepEqual(await kinds('owner', c), ['cases', 'images', 'log', 'notes', 'patients', 'settings']);
assert.deepEqual(await kinds('doc', c), ['cases', 'images', 'notes', 'patients', 'settings']);
assert.deepEqual(await kinds('rec', c), ['cases', 'patients', 'settings']);
assert.deepEqual(await kinds('other', c), [], 'outsider sees nothing');

await put('rec', c, 'patients', '2', { name: 'منى' });
await fails(put('rec', c, 'notes', '2'), 'reception cannot write notes');
await fails(put('rec', c, 'settings', '1', { rate: 1 }), 'reception cannot change settings');
await fails(put('doc', c, 'settings', '1', { rate: 1 }), 'doctor cannot change settings');
await put('doc', c, 'notes', '2', { text: 'x' });
await fails(put('other', c, 'patients', '3'), 'outsider cannot write');
await fails(as('owner', "insert into records (clinic_id, kind, id) values ($1, 'secrets', '1')", [c]), 'unknown kind');

// log: staff add entries, cannot read or rewrite them
// same SQL PostgREST builds for Prefer: resolution=ignore-duplicates with on_conflict
const addLog = id => as('rec', "insert into records (clinic_id, kind, id, data) values ($1, 'log', $2, '{}') on conflict (clinic_id, kind, id) do nothing", [c, id]);
await addLog('9'); await addLog('9');
assert.deepEqual(await kinds('rec', c), ['cases', 'log', 'patients', 'patients', 'settings'], 'reception reads back only its own log entry');
await addLog('1'); // admin's entry with the same id: silently left as it was
await fails(put('rec', c, 'log', '1', { hacked: true }), 'reception cannot overwrite a log entry');
await fails(put('rec', c, 'log', '9', { hacked: true }), 'nor its own');
assert.equal((await as('owner', "select count(*)::int n from records where kind = 'log'"))[0].n, 2);

// server stamps the author
assert.equal((await as('owner', "select updated_by from records where kind = 'patients' and id = '2'"))[0].updated_by, U.rec);

// members list: admin sees all, staff only themselves
assert.equal((await as('owner', 'select * from members where clinic_id = $1', [c])).length, 3);
assert.equal((await as('rec', 'select * from members')).length, 1);
await fails(as('owner', "insert into members values ($1, $2, 'o@x.iq', 'admin')", [c, U.other]), 'members only via functions');
await as('owner', 'select remove_member($1, $2)', [c, U.rec]);
assert.deepEqual(await kinds('rec', c), [], 'removed staff lose access');
await as('owner', "select set_member($1, 'rec@x.iq', 'reception')", [c]);

// image files: clinical folder hidden from reception, receipts allowed
const img = (who, path) => as(who, "insert into storage.objects values ('images', $1)", [path]);
await img('doc', `${c}/c/x1`);
await fails(img('rec', `${c}/c/x2`), 'reception cannot upload x-rays');
await img('rec', `${c}/r/receipt1`);
const seen = async who => (await as(who, 'select name from storage.objects order by name')).map(r => r.name.split('/').slice(1).join('/'));
assert.deepEqual(await seen('rec'), ['r/receipt1']);
assert.deepEqual(await seen('doc'), ['c/x1', 'r/receipt1']);
assert.deepEqual(await seen('other'), []);
await fails(img('other', `${c}/r/y`), 'outsider cannot upload');
await fails(img('owner', `not-a-clinic/c/y`), 'bad path');
const gone = async (who, path) => (await as(who, 'delete from storage.objects where name = $1 returning name', [path])).length;
assert.equal(await gone('rec', `${c}/c/x1`), 0, 'reception cannot delete x-rays');
assert.equal(await gone('other', `${c}/r/receipt1`), 0, 'outsider cannot delete');
assert.equal(await gone('rec', `${c}/r/receipt1`), 1, 'reception deletes a receipt');
assert.equal(await gone('doc', `${c}/c/x1`), 1, 'doctor deletes an x-ray');

console.log('rls ok');

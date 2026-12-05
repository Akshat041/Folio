import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

test('archive migration isolates rows and storage paths by owner', async () => {
  const db = new PGlite()
  const owner = '0b594180-bc18-4e51-b604-b870137fd002'
  const other = 'afb3c2fe-65fe-4c61-ba51-1618e87cc203'
  try {
    // Provide the Supabase relations and role helpers used by the migration.
    await db.exec(`
      create schema auth;
      create schema storage;
      create role anon;
      create role authenticated;
      create table auth.users (id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
      $$;
      create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint);
      create table storage.objects (bucket_id text references storage.buckets, name text);
      alter table storage.objects enable row level security;
      create function storage.foldername(text) returns text[] language sql immutable as $$
        select (string_to_array($1, '/'))[1:cardinality(string_to_array($1, '/'))-1]
      $$;
      grant usage on schema auth, storage to anon, authenticated;
      insert into auth.users values ('${owner}'), ('${other}');
    `)
    await db.exec(await readFile('supabase/migrations/20261205000000_init.sql', 'utf8'))
    await db.exec(`
      grant select, insert, delete, update on posts, storage.objects to anon, authenticated;
      set role authenticated;
      select set_config('request.jwt.claim.sub', '${owner}', false);
      insert into posts (id, entry) values ('owned', '{"text":"private"}');
      insert into storage.objects values ('media', '${owner}/owned/image');
    `)
    assert.equal((await db.query('select * from posts')).rows.length, 1)
    assert.equal((await db.query('select * from storage.objects')).rows.length, 1)
    await db.exec(`select set_config('request.jwt.claim.sub', '${other}', false)`)
    assert.equal((await db.query('select * from posts')).rows.length, 0)
    assert.equal((await db.query('select * from storage.objects')).rows.length, 0)
    await assert.rejects(db.exec(`insert into posts (id,user_id,entry) values ('foreign','${owner}','{}')`), /row-level security/)
    await assert.rejects(db.exec(`insert into storage.objects values ('media','${owner}/foreign/image')`), /row-level security/)
    await db.exec(`set role anon; select set_config('request.jwt.claim.sub', '', false)`)
    assert.equal((await db.query('select * from posts')).rows.length, 0)
    assert.equal((await db.query('select * from storage.objects')).rows.length, 0)
    await db.exec('reset role')
    assert.equal((await db.query("select public from storage.buckets where id='media'")).rows[0].public, false)
  } finally { await db.close() }
})

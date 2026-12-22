import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PERMISSIONS, ROLES } from './catalogue';

const dir = join(__dirname, '../../../../supabase/migrations');
const sql = readdirSync(dir)
  .filter((f) => f.endsWith('_rbac_catalogue.sql'))
  .map((f) => readFileSync(join(dir, f), 'utf8'))
  .join('\n');

describe('RBAC catalogue matches the database migration', () => {
  it('permissions', () => {
    const block = sql.slice(sql.indexOf('insert into public.permissions'), sql.indexOf('insert into public.roles'));
    const keys = [...block.matchAll(/\('([a-z.]+)',/g)].map((m) => m[1]);
    expect(keys.sort()).toEqual([...PERMISSIONS].sort());
  });
  it('roles', () => {
    const block = sql.slice(sql.indexOf('insert into public.roles'), sql.indexOf('-- owner: everything'));
    const rows = [...block.matchAll(/\('([a-z_]+)',\s*'[^']+',\s*'(\w+)',\s*(\d+),\s*(true|false)\)/g)].map((m) => [
      m[1], m[2], Number(m[3]), m[4] === 'true',
    ]);
    expect(rows).toEqual(Object.entries(ROLES).map(([k, r]) => [k, r.scope, r.rank, r.singleBranch]));
  });
});

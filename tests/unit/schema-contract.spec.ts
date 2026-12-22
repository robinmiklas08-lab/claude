import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import {
  CITY_COLUMNS, CITY_SELECT, COLUMN_USAGE, DISH_SELECT, RESTAURANT_SELECT,
} from '@/lib/data/supabase-columns';
import { MENU_CATEGORIES } from '@/lib/data/supabase-mappers';
import { PROFILE_COLUMNS } from '@/lib/auth/profile';
import { BIO_FORBIDDEN, HANDLE_PATTERN, LIMITS, NAME_FORBIDDEN, NAME_VISIBLE } from '@/lib/profile';

// Offline contract between the app's queries and the Step 2 migrations. Reads SQL files only.
const ROOT = path.resolve(__dirname, '..', '..');
const MIG_DIR = path.join(ROOT, 'supabase', 'migrations');
const sql = fs.readdirSync(MIG_DIR).filter((f) => f.endsWith('.sql')).sort().map((f) => fs.readFileSync(path.join(MIG_DIR, f), 'utf8')).join('\n');
const report = fs.readFileSync(path.join(ROOT, 'supabase', 'tests', 'step4_anon_privileges_report.sql'), 'utf8');

function tableColumns(): Map<string, Set<string>> {
  const tables = new Map<string, Set<string>>();
  for (const m of sql.matchAll(/create table public\.(\w+) \(\n([\s\S]*?)\n\);/g)) {
    const cols = new Set<string>();
    for (const line of m[2].split('\n')) {
      const c = /^ {2}([a-z_]+)\s+\S/.exec(line);
      if (c && !['constraint', 'primary', 'unique', 'check', 'foreign'].includes(c[1])) cols.add(c[1]);
    }
    tables.set(m[1], cols);
  }
  for (const m of sql.matchAll(/alter table public\.(\w+)\s+add column (?:if not exists )?(\w+)/g)) tables.get(m[1])?.add(m[2]);
  return tables;
}

function anonSelectGrants(columns: Map<string, Set<string>>): Map<string, Set<string>> {
  const granted = new Map<string, Set<string>>();
  const add = (t: string, cols: Iterable<string>) => granted.set(t, new Set([...(granted.get(t) ?? []), ...cols]));
  for (const m of sql.matchAll(/grant select \(([^)]*)\)\s+on public\.(\w+) to ([^;]+);/g)) {
    if (/\banon\b/.test(m[3])) add(m[2], m[1].split(',').map((c) => c.trim()).filter(Boolean));
  }
  for (const m of sql.matchAll(/grant select on ([^;]+?) to ([^;]+);/g)) {
    if (!/\banon\b/.test(m[2])) continue;
    for (const t of m[1].split(',')) {
      const name = t.trim().replace(/^public\./, '');
      add(name, columns.get(name) ?? []);
    }
  }
  return granted;
}

const columns = tableColumns();
const grants = anonSelectGrants(columns);

test('the parser found the tables and grants it relies on', () => {
  for (const t of ['cities', 'cuisines', 'restaurants', 'restaurant_hours', 'dishes']) {
    expect(columns.get(t)?.size, `columns of ${t}`).toBeGreaterThan(1);
    expect(grants.get(t)?.size, `anon grants on ${t}`).toBeGreaterThan(1);
  }
});

test('every column the app selects exists and is readable by anon', () => {
  const problems: string[] = [];
  for (const [table, cols] of Object.entries(COLUMN_USAGE)) {
    for (const col of cols) {
      if (!columns.get(table)?.has(col)) problems.push(`${table}.${col} does not exist`);
      else if (!grants.get(table)?.has(col)) problems.push(`${table}.${col} is not granted to anon`);
    }
  }
  expect(problems).toEqual([]);
});

test('the app never selects demo seed, contact, lifecycle or internal columns', () => {
  const all = Object.entries(COLUMN_USAGE).flatMap(([t, cols]) => cols.map((c) => `${t}.${c}`));
  const banned = all.filter((c) => /_seed$|contact_|website_url|legacy_key|archived_at|suspended_at|published_|status$|created_at|updated_at/.test(c));
  expect(banned).toEqual([]);
  for (const select of [CITY_SELECT, RESTAURANT_SELECT, DISH_SELECT]) {
    expect(select).not.toContain('*');
    expect(select).not.toMatch(/seed/);
  }
});

test('the select strings contain exactly the declared columns', () => {
  const names = (s: string) => s.replace(/\w+:\w+(!inner)?\([^)]*\)/g, '').split(',').filter(Boolean);
  expect(names(CITY_SELECT)).toEqual([...CITY_COLUMNS]);
  expect(names(DISH_SELECT)).toEqual([...COLUMN_USAGE.dishes]);
  const embeds = [...RESTAURANT_SELECT.matchAll(/(\w+):(\w+)(?:!inner)?\(([^)]*)\)/g)].map((m) => `${m[2]}:${m[3]}`);
  expect(embeds).toEqual(['cuisines:name', 'cities:slug', 'restaurant_hours:weekday,opens,closes,is_closed']);
  expect(names(RESTAURANT_SELECT)).toEqual([...COLUMN_USAGE.restaurants]);
});

test('the privilege report checks every column the app selects', () => {
  const block = /need\(tbl, col\) as \(values([\s\S]*?)\),\nforbidden/.exec(report)?.[1] ?? '';
  const need = new Set([...block.matchAll(/\('(\w+)','(\w+)'\)/g)].map((m) => `${m[1]}.${m[2]}`));
  expect(need.size).toBeGreaterThan(40);
  const missing = Object.entries(COLUMN_USAGE).flatMap(([t, cols]) => cols.map((c) => `${t}.${c}`)).filter((c) => !need.has(c));
  expect(missing).toEqual([]);
});

test('menu categories match the database enum', () => {
  const body = /create type public\.dish_category\s+as enum \(([^)]*)\)/.exec(sql)?.[1] ?? '';
  const values = [...body.matchAll(/'([^']+)'/g)].map((m) => m[1]);
  expect([...MENU_CATEGORIES]).toEqual(values);
});

test('anon has no write grants in the migrations', () => {
  expect(sql).not.toMatch(/grant\s+(insert|update|delete|truncate|all)[^;]*\bto\b[^;]*\banon\b/i);
});

test('the profile rules of the app are the checks of the migration', () => {
  const checks = sql.slice(sql.indexOf('create table public.profiles ('), sql.indexOf('create index profiles_city_id_idx'));
  expect(checks).toContain(`char_length(handle) between ${LIMITS.handleMin} and ${LIMITS.handleMax} and handle ~ '${HANDLE_PATTERN.source}'`);
  expect(checks).toContain(`char_length(display_name) between 1 and ${LIMITS.name}\n`);
  expect(checks).toContain(`display_name ~ '${NAME_VISIBLE.source}'`);
  expect(checks).toContain(`display_name !~ '${NAME_FORBIDDEN.source}'`);
  expect(checks).toContain(`char_length(bio) between 1 and ${LIMITS.bio}\n`);
  expect(checks).toContain(`bio !~ '${BIO_FORBIDDEN.source}'`);
  // The app tells these refusals apart by name.
  const code = fs.readFileSync(path.join(ROOT, 'lib/auth/profile.ts'), 'utf8');
  for (const [, name] of code.matchAll(/case '(profiles_\w+)'/g)) {
    if (name !== 'profiles_city_id_fkey') expect(checks).toContain(`constraint ${name} `); // PostgreSQL names that one itself
  }
  expect(checks).toMatch(/city_id\s+uuid references public\.cities\(id\)/);
});

test('a signed-in visitor may read and write exactly the profile columns that the app uses, and guests none', () => {
  const right = (name: string) => new RegExp(`grant ${name} \\(([^)]+)\\) on public\\.profiles to authenticated;`).exec(sql)![1].split(', ');
  for (const column of PROFILE_COLUMNS) expect(right('select')).toContain(column);
  for (const column of ['handle', 'display_name', 'bio', 'city_id']) expect(right('insert')).toContain(column);
  for (const column of ['display_name', 'bio', 'city_id']) expect(right('update')).toContain(column);
  expect(right('update')).not.toContain('handle');
  expect(grants.has('profiles')).toBe(false);
});

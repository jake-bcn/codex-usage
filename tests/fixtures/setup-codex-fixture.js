import { execFileSync } from 'node:child_process';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const fixtureRoot = path.join(__dirname, 'codex-root');
const codexDir = path.join(fixtureRoot, '.codex');

function formatDateParts(date) {
  const year = String(date.getFullYear());
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return { year, month, day, dateString: `${year}-${month}-${day}` };
}

function shiftDays(date, offset) {
  const copy = new Date(date);
  copy.setDate(copy.getDate() + offset);
  return copy;
}

const today = new Date();
const yesterday = shiftDays(today, -1);
const todayParts = formatDateParts(today);
const yesterdayParts = formatDateParts(yesterday);

await rm(codexDir, { recursive: true, force: true });

const todaySessionsDir = path.join(codexDir, 'sessions', todayParts.year, todayParts.month, todayParts.day);
const yesterdaySessionsDir = path.join(codexDir, 'sessions', yesterdayParts.year, yesterdayParts.month, yesterdayParts.day);
await mkdir(todaySessionsDir, { recursive: true });
await mkdir(yesterdaySessionsDir, { recursive: true });

await writeFile(
  path.join(codexDir, 'history.jsonl'),
  [
    JSON.stringify({ session_id: 'fixture-session-today', ts: Math.floor(today.getTime() / 1000), text: 'today question' }),
    JSON.stringify({ session_id: 'fixture-session-yesterday', ts: Math.floor(yesterday.getTime() / 1000), text: 'yesterday question' })
  ].join('\n') + '\n'
);

await writeFile(
  path.join(todaySessionsDir, 'rollout-fixture-session-today.jsonl'),
  [
    JSON.stringify({
      timestamp: `${todayParts.dateString}T12:00:00.000Z`,
      type: 'session_meta',
      payload: {
        id: 'fixture-session-today',
        timestamp: `${todayParts.dateString}T12:00:00.000Z`,
        cwd: '/var/www/html/example/project-a'
      }
    }),
    JSON.stringify({ timestamp: `${todayParts.dateString}T12:00:01.000Z`, type: 'event_msg', payload: { type: 'user_message', message: 'today question' } }),
    JSON.stringify({ timestamp: `${todayParts.dateString}T12:00:02.000Z`, type: 'event_msg', payload: { type: 'token_count', info: { last_token_usage: { input_tokens: 11, cached_input_tokens: 4, output_tokens: 6 } } } }),
    JSON.stringify({ timestamp: `${todayParts.dateString}T12:00:03.000Z`, type: 'event_msg', payload: { type: 'task_complete', turn_id: 'fixture-turn-today' } })
  ].join('\n') + '\n'
);

await writeFile(
  path.join(yesterdaySessionsDir, 'rollout-fixture-session-yesterday.jsonl'),
  [
    JSON.stringify({
      timestamp: `${yesterdayParts.dateString}T12:00:00.000Z`,
      type: 'session_meta',
      payload: {
        id: 'fixture-session-yesterday',
        timestamp: `${yesterdayParts.dateString}T12:00:00.000Z`,
        cwd: '/var/www/html/example/project-b'
      }
    }),
    JSON.stringify({ timestamp: `${yesterdayParts.dateString}T12:00:01.000Z`, type: 'event_msg', payload: { type: 'user_message', message: 'yesterday question' } }),
    JSON.stringify({ timestamp: `${yesterdayParts.dateString}T12:00:02.000Z`, type: 'event_msg', payload: { type: 'token_count', info: { last_token_usage: { input_tokens: 7, cached_input_tokens: 1, output_tokens: 2 } } } }),
    JSON.stringify({ timestamp: `${yesterdayParts.dateString}T12:00:03.000Z`, type: 'event_msg', payload: { type: 'task_complete', turn_id: 'fixture-turn-yesterday' } })
  ].join('\n') + '\n'
);

const sqlitePath = path.join(codexDir, 'state_5.sqlite');
execFileSync(
  'python3',
  [
    '-c',
    [
      'import sqlite3, sys',
      'db = sqlite3.connect(sys.argv[1])',
      "db.execute('drop table if exists threads')",
      "db.execute('create table threads (id text primary key, model text, cwd text)')",
      "db.execute('insert into threads (id, model, cwd) values (?, ?, ?)', ('fixture-session-today', 'gpt-5.4-mini', '/var/www/html/example/project-a'))",
      "db.execute('insert into threads (id, model, cwd) values (?, ?, ?)', ('fixture-session-yesterday', 'gpt-5.5', '/var/www/html/example/project-b'))",
      'db.commit()'
    ].join('; '),
    sqlitePath
  ],
  { stdio: ['ignore', 'ignore', 'ignore'] }
);

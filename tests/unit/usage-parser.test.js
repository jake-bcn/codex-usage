import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

import { scanCodexUsage } from '../../src/shared/usage-parser.js';

async function createFixture() {
  const root = await mkdtemp(path.join(tmpdir(), 'codex-usage-fixture-'));
  const codexDir = path.join(root, '.codex');
  const sessionsDir = path.join(codexDir, 'sessions', '2026', '06', '02');
  await mkdir(sessionsDir, { recursive: true });

  await writeFile(
    path.join(codexDir, 'history.jsonl'),
    [
      JSON.stringify({ session_id: 'session-1', ts: 1717243200, text: 'first question' }),
      JSON.stringify({ session_id: 'session-1', ts: 1717246800, text: 'follow up question' })
    ].join('\n')
  );

  await writeFile(
    path.join(sessionsDir, 'rollout-session-1.jsonl'),
    [
      JSON.stringify({
        timestamp: '2026-06-02T01:00:00.000Z',
        type: 'session_meta',
        payload: {
          id: 'session-1',
          timestamp: '2026-06-02T01:00:00.000Z',
          cwd: '/var/www/html/example/project-a'
        }
      }),
      JSON.stringify({
        timestamp: '2026-06-02T01:00:01.000Z',
        type: 'event_msg',
        payload: {
          type: 'user_message',
          message: 'first question'
        }
      }),
      JSON.stringify({
        timestamp: '2026-06-02T01:00:02.000Z',
        type: 'event_msg',
        payload: {
          type: 'token_count',
          info: {
            total_token_usage: {
              input_tokens: 12,
              cached_input_tokens: 3,
              output_tokens: 5
            },
            last_token_usage: {
              input_tokens: 12,
              cached_input_tokens: 3,
              output_tokens: 5
            }
          }
        }
      }),
      JSON.stringify({
        timestamp: '2026-06-02T01:00:03.000Z',
        type: 'event_msg',
        payload: {
          type: 'task_complete',
          turn_id: 'turn-1'
        }
      }),
      JSON.stringify({
        timestamp: '2026-06-02T02:00:01.000Z',
        type: 'event_msg',
        payload: {
          type: 'user_message',
          message: 'follow up question'
        }
      }),
      JSON.stringify({
        timestamp: '2026-06-02T02:00:02.000Z',
        type: 'event_msg',
        payload: {
          type: 'token_count',
          info: {
            total_token_usage: {
              input_tokens: 7,
              cached_input_tokens: 1,
              output_tokens: 2
            },
            last_token_usage: {
              input_tokens: 7,
              cached_input_tokens: 1,
              output_tokens: 2
            }
          }
        }
      }),
      JSON.stringify({
        timestamp: '2026-06-02T02:00:03.000Z',
        type: 'event_msg',
        payload: {
          type: 'task_complete',
          turn_id: 'turn-2'
        }
      })
    ].join('\n')
  );

  const sqlitePath = path.join(codexDir, 'state_5.sqlite');
  execFileSync(
    'python3',
    [
      '-c',
      [
        'import sqlite3, sys',
        'db = sqlite3.connect(sys.argv[1])',
        "db.execute('create table threads (id text primary key, model text, cwd text)')",
        "db.execute('insert into threads (id, model, cwd) values (?, ?, ?)', ('session-1', 'gpt-5.4-mini', '/var/www/html/example/project-a'))",
        'db.commit()'
      ].join('; '),
      sqlitePath
    ],
    { stdio: ['ignore', 'ignore', 'ignore'] }
  );

  return root;
}

test('scanCodexUsage groups question turns and token usage by day, model, and project', async () => {
  const root = await createFixture();
  const result = await scanCodexUsage(root);

  assert.equal(result.turns.length, 2);
  assert.deepEqual(result.turns[0], {
    id: 'session-1:1',
    sessionId: 'session-1',
    question: 'first question',
    date: '2026-06-02',
    model: 'gpt-5.4-mini',
    projectPath: '/var/www/html/example/project-a',
    projectName: 'project-a',
    inputTokens: 12,
    cacheTokens: 3,
    outputTokens: 5,
    totalTokens: 20
  });

  assert.deepEqual(result.turns[1], {
    id: 'session-1:2',
    sessionId: 'session-1',
    question: 'follow up question',
    date: '2026-06-02',
    model: 'gpt-5.4-mini',
    projectPath: '/var/www/html/example/project-a',
    projectName: 'project-a',
    inputTokens: 7,
    cacheTokens: 1,
    outputTokens: 2,
    totalTokens: 10
  });

  assert.deepEqual(result.daily[0], {
    date: '2026-06-02',
    inputTokens: 19,
    cacheTokens: 4,
    outputTokens: 7,
    totalTokens: 30,
    questionCount: 2
  });
  assert.deepEqual(result.models[0], {
    model: 'gpt-5.4-mini',
    inputTokens: 19,
    cacheTokens: 4,
    outputTokens: 7,
    totalTokens: 30,
    questionCount: 2
  });
  assert.deepEqual(result.projects[0], {
    projectPath: '/var/www/html/example/project-a',
    projectName: 'project-a',
    inputTokens: 19,
    cacheTokens: 4,
    outputTokens: 7,
    totalTokens: 30,
    questionCount: 2
  });
});

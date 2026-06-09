import assert from 'node:assert/strict';
import { mkdtemp, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

import { loadUsageViewModel } from '../../src/server/usage-service.js';

async function createFixture() {
  const root = await mkdtemp(path.join(tmpdir(), 'codex-service-fixture-'));
  const codexDir = path.join(root, '.codex');
  const sessionsDay1 = path.join(codexDir, 'sessions', '2026', '06', '02');
  const sessionsDay2 = path.join(codexDir, 'sessions', '2026', '06', '05');
  await mkdir(sessionsDay1, { recursive: true });
  await mkdir(sessionsDay2, { recursive: true });

  await writeFile(
    path.join(codexDir, 'history.jsonl'),
    [
      JSON.stringify({ session_id: 'session-1', ts: 1717243200, text: 'first question' }),
      JSON.stringify({ session_id: 'session-2', ts: 1717246800, text: 'second question' })
    ].join('\n')
  );

  await writeFile(
    path.join(sessionsDay1, 'rollout-session-1.jsonl'),
    [
      JSON.stringify({
        timestamp: '2026-06-02T01:00:00.000Z',
        type: 'session_meta',
        payload: {
          id: 'session-1',
          timestamp: '2026-06-02T01:00:00.000Z',
          cwd: '/var/www/html/example/project-a',
          model: 'gpt-5.4-mini'
        }
      }),
      JSON.stringify({ timestamp: '2026-06-02T01:00:01.000Z', type: 'event_msg', payload: { type: 'user_message', message: 'first question' } }),
      JSON.stringify({ timestamp: '2026-06-02T01:00:02.000Z', type: 'event_msg', payload: { type: 'token_count', info: { last_token_usage: { input_tokens: 12, cached_input_tokens: 3, output_tokens: 5 } } } }),
      JSON.stringify({ timestamp: '2026-06-02T01:00:03.000Z', type: 'event_msg', payload: { type: 'task_complete', turn_id: 'turn-1' } })
    ].join('\n')
  );

  await writeFile(
    path.join(sessionsDay2, 'rollout-session-2.jsonl'),
    [
      JSON.stringify({
        timestamp: '2026-06-02T02:00:00.000Z',
        type: 'session_meta',
        payload: {
          id: 'session-2',
          timestamp: '2026-06-02T02:00:00.000Z',
          cwd: '/var/www/html/example/project-b',
          model: 'gpt-5.5'
        }
      }),
      JSON.stringify({ timestamp: '2026-06-05T02:00:01.000Z', type: 'event_msg', payload: { type: 'user_message', message: 'second question' } }),
      JSON.stringify({ timestamp: '2026-06-05T02:00:02.000Z', type: 'event_msg', payload: { type: 'token_count', info: { last_token_usage: { input_tokens: 7, cached_input_tokens: 1, output_tokens: 2 } } } }),
      JSON.stringify({ timestamp: '2026-06-05T02:00:03.000Z', type: 'event_msg', payload: { type: 'task_complete', turn_id: 'turn-2' } })
    ].join('\n')
  );

  return root;
}

test('loadUsageViewModel filters turn, daily, and overview data by model', async () => {
  const root = await createFixture();
  const result = await loadUsageViewModel(root, { model: 'gpt-5.4-mini' });

  assert.equal(result.turns.length, 1);
  assert.equal(result.turns[0].model, 'gpt-5.4-mini');
  assert.equal(result.daily.length, 1);
  assert.equal(result.overview.lastDay.totalTokens, 20);
  assert.equal(result.overview.lastWeek.totalTokens, 20);
  assert.equal(result.models.length, 1);
  assert.equal(result.projects.length, 1);
});

test('loadUsageViewModel filters turns by from and to dates', async () => {
  const root = await createFixture();
  const result = await loadUsageViewModel(root, { from: '2026-06-05', to: '2026-06-05' });

  assert.equal(result.turns.length, 1);
  assert.equal(result.turns[0].date, '2026-06-05');
  assert.equal(result.daily.length, 1);
  assert.equal(result.daily[0].date, '2026-06-05');
});

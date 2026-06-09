import { readFile, readdir, stat } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';

function toDateString(value) {
  return new Date(value).toISOString().slice(0, 10);
}

function safeJsonParse(line) {
  try {
    return JSON.parse(line);
  } catch {
    return null;
  }
}

function projectNameFromPath(projectPath) {
  if (!projectPath) {
    return 'unknown';
  }
  return path.basename(projectPath.replace(/[/\\]+$/, '')) || projectPath;
}

async function fileExists(filePath) {
  try {
    const s = await stat(filePath);
    return s.isFile();
  } catch {
    return false;
  }
}

async function dirExists(dirPath) {
  try {
    const s = await stat(dirPath);
    return s.isDirectory();
  } catch {
    return false;
  }
}

async function listJsonlFiles(dirPath, results = []) {
  let entries = [];
  try {
    entries = await readdir(dirPath, { withFileTypes: true });
  } catch {
    return results;
  }

  for (const entry of entries) {
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      await listJsonlFiles(fullPath, results);
      continue;
    }
    if (entry.isFile() && entry.name.endsWith('.jsonl')) {
      results.push(fullPath);
    }
  }

  return results;
}

async function readJsonl(filePath) {
  const text = await readFile(filePath, 'utf8');
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map(safeJsonParse)
    .filter(Boolean);
}

function loadThreadMetadataSync(codexDir) {
  const sqlitePath = path.join(codexDir, 'state_5.sqlite');
  try {
    const s = execFileSync(
      'python3',
      [
        '-c',
        [
          'import json, sqlite3, sys',
          'db = sqlite3.connect(sys.argv[1])',
          'db.row_factory = sqlite3.Row',
          "rows = db.execute('select id, model, cwd from threads').fetchall()",
          "print(json.dumps([{'id': row['id'], 'model': row['model'], 'cwd': row['cwd']} for row in rows]))"
        ].join('; '),
        sqlitePath
      ],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }
    );
    const rows = JSON.parse(s || '[]');
    return new Map(rows.map((row) => [row.id, row]));
  } catch {
    return new Map();
  }
}

function ensureTurn(map, sessionId, index, meta, message, timestamp) {
  const question = typeof message === 'string' && message.trim() ? message.trim() : '';
  return {
    id: `${sessionId}:${index}`,
    sessionId,
    question,
    date: toDateString(timestamp),
    model: meta.model || 'unknown',
    projectPath: meta.cwd || 'unknown',
    projectName: projectNameFromPath(meta.cwd),
    inputTokens: 0,
    cacheTokens: 0,
    outputTokens: 0,
    totalTokens: 0
  };
}

function finalizeTurn(turns, turn) {
  if (!turn) {
    return;
  }
  turn.totalTokens = turn.inputTokens + turn.cacheTokens + turn.outputTokens;
  turns.push(turn);
}

function summarize(items, keyFn) {
  const map = new Map();
  for (const item of items) {
    const key = keyFn(item);
    const current = map.get(key) || {
      inputTokens: 0,
      cacheTokens: 0,
      outputTokens: 0,
      totalTokens: 0,
      questionCount: 0
    };
    current.inputTokens += item.inputTokens;
    current.cacheTokens += item.cacheTokens;
    current.outputTokens += item.outputTokens;
    current.totalTokens += item.totalTokens;
    current.questionCount += 1;
    map.set(key, current);
  }
  return [...map.entries()]
    .map(([key, value]) => ({ key, ...value }))
    .sort((a, b) => String(a.key).localeCompare(String(b.key)));
}

export async function scanCodexUsage(rootDir) {
  const codexDir = (await dirExists(path.join(rootDir, '.codex'))) ? path.join(rootDir, '.codex') : rootDir;
  const historyPath = path.join(codexDir, 'history.jsonl');
  const sessionsDir = path.join(codexDir, 'sessions');
  const historyBySession = new Map();
  const threadMetadata = loadThreadMetadataSync(codexDir);

  if (await fileExists(historyPath)) {
    for (const entry of await readJsonl(historyPath)) {
      if (!entry.session_id || typeof entry.text !== 'string') {
        continue;
      }
      const list = historyBySession.get(entry.session_id) || [];
      list.push({ ts: Number(entry.ts) || 0, text: entry.text });
      historyBySession.set(entry.session_id, list);
    }
  }

  const sessionFiles = await listJsonlFiles(sessionsDir);
  const turns = [];

  for (const sessionFile of sessionFiles) {
    const entries = await readJsonl(sessionFile);
    let sessionId = null;
    const meta = { model: 'unknown', cwd: 'unknown' };
    let currentTurn = null;
    let turnIndex = 0;

    for (const entry of entries) {
      if (entry.type === 'session_meta' && entry.payload) {
        sessionId = entry.payload.id || sessionId;
        const threadMeta = threadMetadata.get(sessionId || '');
        meta.model = entry.payload.model || threadMeta?.model || meta.model;
        meta.cwd = entry.payload.cwd || threadMeta?.cwd || meta.cwd;
        continue;
      }

      if (entry.type !== 'event_msg' || !entry.payload) {
        continue;
      }

      if (entry.payload.type === 'user_message') {
        if (currentTurn) {
          finalizeTurn(turns, currentTurn);
        }
        turnIndex += 1;
        const ts = entry.timestamp || new Date().toISOString();
        currentTurn = ensureTurn(turns, sessionId || path.basename(sessionFile), turnIndex, meta, entry.payload.message, ts);
        continue;
      }

      if (entry.payload.type === 'token_count' && currentTurn) {
        const usage = entry.payload.info?.last_token_usage || {};
        currentTurn.inputTokens += Number(usage.input_tokens) || 0;
        currentTurn.cacheTokens += Number(usage.cached_input_tokens) || 0;
        currentTurn.outputTokens += Number(usage.output_tokens) || 0;
      }

      if (entry.payload.type === 'task_complete' && currentTurn) {
        finalizeTurn(turns, currentTurn);
        currentTurn = null;
      }
    }

    if (currentTurn) {
      finalizeTurn(turns, currentTurn);
    }
  }

  for (const turn of turns) {
    if (!turn.question) {
      const historyItems = historyBySession.get(turn.sessionId) || [];
      turn.question = historyItems.map((item) => item.text).filter(Boolean).join(' | ') || 'unknown';
    }
  }

  turns.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));

  const daily = summarize(turns, (item) => item.date).map(({ key, ...rest }) => ({ date: key, ...rest }));
  const models = summarize(turns, (item) => item.model).map(({ key, ...rest }) => ({ model: key, ...rest }));
  const projects = summarize(turns, (item) => item.projectPath).map(({ key, ...rest }) => ({
    projectPath: key,
    projectName: projectNameFromPath(key),
    ...rest
  }));

  return { turns, daily, models, projects };
}

import path from 'node:path';
import { scanCodexUsage } from '../shared/usage-parser.js';

function withinLastDays(date, days, latestDate) {
  const current = new Date(`${date}T00:00:00.000Z`).getTime();
  const latest = new Date(`${latestDate}T00:00:00.000Z`).getTime();
  const diffDays = Math.floor((latest - current) / 86400000);
  return diffDays >= 0 && diffDays < days;
}

function sumTurns(turns) {
  return turns.reduce(
    (acc, turn) => {
      acc.inputTokens += turn.inputTokens;
      acc.cacheTokens += turn.cacheTokens;
      acc.outputTokens += turn.outputTokens;
      acc.totalTokens += turn.totalTokens;
      acc.questionCount += 1;
      return acc;
    },
    { inputTokens: 0, cacheTokens: 0, outputTokens: 0, totalTokens: 0, questionCount: 0 }
  );
}

function filterBySelections(turns, filters) {
  return turns.filter((turn) => {
    if (filters.model && turn.model !== filters.model) {
      return false;
    }
    if (filters.project && turn.projectPath !== filters.project) {
      return false;
    }
    if (filters.date && turn.date !== filters.date) {
      return false;
    }
    if (filters.from && turn.date < filters.from) {
      return false;
    }
    if (filters.to && turn.date > filters.to) {
      return false;
    }
    return true;
  });
}

function aggregateDaily(turns) {
  const map = new Map();
  for (const turn of turns) {
    const current = map.get(turn.date) || {
      date: turn.date,
      inputTokens: 0,
      cacheTokens: 0,
      outputTokens: 0,
      totalTokens: 0,
      questionCount: 0
    };
    current.inputTokens += turn.inputTokens;
    current.cacheTokens += turn.cacheTokens;
    current.outputTokens += turn.outputTokens;
    current.totalTokens += turn.totalTokens;
    current.questionCount += 1;
    map.set(turn.date, current);
  }
  return [...map.values()].sort((a, b) => a.date.localeCompare(b.date));
}

function aggregateBy(turns, keyFn, extraFn = () => ({})) {
  const map = new Map();
  for (const turn of turns) {
    const key = keyFn(turn);
    const current = map.get(key) || {
      ...extraFn(turn),
      inputTokens: 0,
      cacheTokens: 0,
      outputTokens: 0,
      totalTokens: 0,
      questionCount: 0
    };
    current.inputTokens += turn.inputTokens;
    current.cacheTokens += turn.cacheTokens;
    current.outputTokens += turn.outputTokens;
    current.totalTokens += turn.totalTokens;
    current.questionCount += 1;
    map.set(key, current);
  }
  return [...map.entries()]
    .map(([key, value]) => ({ key, ...value }))
    .sort((a, b) => String(a.key).localeCompare(String(b.key)));
}

function buildOverview(daily) {
  if (!daily.length) {
    return {
      latestDate: null,
      lastDay: { inputTokens: 0, cacheTokens: 0, outputTokens: 0, totalTokens: 0, questionCount: 0 },
      lastWeek: { inputTokens: 0, cacheTokens: 0, outputTokens: 0, totalTokens: 0, questionCount: 0 },
      lastMonth: { inputTokens: 0, cacheTokens: 0, outputTokens: 0, totalTokens: 0, questionCount: 0 }
    };
  }

  const latestDate = daily[daily.length - 1].date;
  const recent = (days) => sumTurns(daily.filter((item) => withinLastDays(item.date, days, latestDate)));

  return {
    latestDate,
    lastDay: recent(1),
    lastWeek: recent(7),
    lastMonth: recent(30)
  };
}

export async function loadUsageViewModel(rootDir, filters = {}) {
  const source = await scanCodexUsage(rootDir);
  const filteredTurns = filterBySelections(source.turns, filters);
  const daily = aggregateDaily(filteredTurns);
  const models = aggregateBy(filteredTurns, (turn) => turn.model, (turn) => ({ model: turn.model }))
    .map(({ key, ...rest }) => ({ model: key, ...rest }));
  const projects = aggregateBy(filteredTurns, (turn) => turn.projectPath, (turn) => ({
    projectPath: turn.projectPath,
    projectName: turn.projectName
  }))
    .map(({ key, ...rest }) => ({ projectPath: key, projectName: rest.projectName || path.basename(key), ...rest }));

  return {
    turns: filteredTurns,
    daily,
    overview: buildOverview(daily),
    models,
    projects,
    chart: daily,
    sourceRoot: path.resolve(rootDir),
    stats: {
      unknownModelCount: filteredTurns.filter((turn) => turn.model === 'unknown').length
    }
  };
}

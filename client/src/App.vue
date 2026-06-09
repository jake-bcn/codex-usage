<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';

const rootPath = ref(localStorage.getItem('codex-usage-root') || import.meta.env.VITE_CODEX_USAGE_ROOT || '/root');
const rawData = ref(null);
const rangePreset = ref('last30');
const fromDate = ref('');
const toDate = ref('');
const modelFilter = ref('');
const projectFilter = ref('');
const selectedDate = ref('');
const detailOpen = ref(false);
const loading = ref(false);
const error = ref('');

const formatTokens = (value) => new Intl.NumberFormat('en-US').format(value || 0);
const todayString = () => new Intl.DateTimeFormat('en-CA').format(new Date());

const groupBy = (turns, keyFn, extraFn = () => ({})) => {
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
};

const inDateRange = (turnDate, from, to) => {
  if (from && turnDate < from) return false;
  if (to && turnDate > to) return false;
  return true;
};

async function loadData() {
  loading.value = true;
  error.value = '';
  try {
    const response = await fetch(`/api/usage-data?root=${encodeURIComponent(rootPath.value)}`);
    const data = await response.json();
    if (!response.ok || !data.ok) {
      throw new Error(data.error || 'Failed to load usage data');
    }
    rawData.value = data;
    if (!selectedDate.value) {
      selectedDate.value = data.daily.at(-1)?.date || '';
    }
  } catch (err) {
    error.value = err instanceof Error ? err.message : String(err);
  } finally {
    loading.value = false;
  }
}

onMounted(loadData);
watch(rootPath, (value) => localStorage.setItem('codex-usage-root', value));
watch(detailOpen, (open) => {
  document.body.style.overflow = open ? 'hidden' : '';
});

onBeforeUnmount(() => {
  document.body.style.overflow = '';
});

function handleKeydown(event) {
  if (event.key === 'Escape' && detailOpen.value) {
    closeDrawer();
  }
}

onMounted(() => {
  window.addEventListener('keydown', handleKeydown);
});

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleKeydown);
});

const baseTurns = computed(() => rawData.value?.turns || []);

const visibleTurns = computed(() => {
  return baseTurns.value.filter((turn) => {
    if (modelFilter.value && turn.model !== modelFilter.value) return false;
    if (projectFilter.value && turn.projectPath !== projectFilter.value) return false;
    return true;
  });
});

const latestVisibleDate = computed(() => visibleTurns.value.at(-1)?.date || '');

const dateFilteredTurns = computed(() => {
  const turns = visibleTurns.value;
  if (!turns.length) {
    return [];
  }

  const latest = latestVisibleDate.value;
  let from = fromDate.value;
  let to = toDate.value;

  if (rangePreset.value === 'today') {
    from = todayString();
    to = from;
  } else if (rangePreset.value === 'lastday' && latest) {
    from = latest;
    to = latest;
  } else if (rangePreset.value === 'last7' && latest) {
    const latestMs = new Date(`${latest}T00:00:00.000Z`).getTime();
    from = new Date(latestMs - 6 * 86400000).toISOString().slice(0, 10);
    to = latest;
  } else if (rangePreset.value === 'last30' && latest) {
    const latestMs = new Date(`${latest}T00:00:00.000Z`).getTime();
    from = new Date(latestMs - 29 * 86400000).toISOString().slice(0, 10);
    to = latest;
  }

  return turns.filter((turn) => inDateRange(turn.date, from, to));
});

const daily = computed(() => groupBy(dateFilteredTurns.value, (turn) => turn.date, (turn) => ({ date: turn.date })).map(({ key, ...rest }) => ({ date: key, ...rest })));
const selectedTurns = computed(() => dateFilteredTurns.value.filter((turn) => turn.date === selectedDate.value));
const modelSummaries = computed(() => groupBy(dateFilteredTurns.value, (turn) => turn.model, (turn) => ({ model: turn.model })).map(({ key, ...rest }) => ({ model: key, ...rest })));
const projectSummaries = computed(() => groupBy(dateFilteredTurns.value, (turn) => turn.projectPath, (turn) => ({ projectPath: turn.projectPath, projectName: turn.projectName })).map(({ key, ...rest }) => ({ projectPath: key, projectName: rest.projectName || key.split('/').filter(Boolean).at(-1) || key, ...rest })));

const dashboard = computed(() => {
  if (!daily.value.length) {
    return {
      lastDay: { inputTokens: 0, cacheTokens: 0, outputTokens: 0, totalTokens: 0, questionCount: 0 },
      lastWeek: { inputTokens: 0, cacheTokens: 0, outputTokens: 0, totalTokens: 0, questionCount: 0 },
      lastMonth: { inputTokens: 0, cacheTokens: 0, outputTokens: 0, totalTokens: 0, questionCount: 0 }
    };
  }
  const latest = new Date(`${daily.value.at(-1).date}T00:00:00.000Z`).getTime();
  const aggregate = (days) => daily.value.reduce((acc, item) => {
    const current = new Date(`${item.date}T00:00:00.000Z`).getTime();
    const diffDays = Math.floor((latest - current) / 86400000);
    if (diffDays >= 0 && diffDays < days) {
      acc.inputTokens += item.inputTokens;
      acc.cacheTokens += item.cacheTokens;
      acc.outputTokens += item.outputTokens;
      acc.totalTokens += item.totalTokens;
      acc.questionCount += item.questionCount;
    }
    return acc;
  }, { inputTokens: 0, cacheTokens: 0, outputTokens: 0, totalTokens: 0, questionCount: 0 });
  return {
    lastDay: aggregate(1),
    lastWeek: aggregate(7),
    lastMonth: aggregate(30)
  };
});

const chartMax = computed(() => Math.max(1, ...daily.value.flatMap((item) => [item.inputTokens, item.cacheTokens, item.outputTokens, item.totalTokens])));

const rangeLabel = computed(() => {
  if (rangePreset.value === 'today') return 'Today';
  if (rangePreset.value === 'lastday') return 'Last day';
  if (rangePreset.value === 'last7') return 'Last 7 days';
  if (rangePreset.value === 'custom') return 'Custom range';
  return 'Last 30 days';
});

const modelUnknownMessage = computed(() => {
  const count = rawData.value?.stats?.unknownModelCount || 0;
  if (!count) {
    return '';
  }
  return `${count} turns still have unknown model because neither session metadata nor sqlite thread metadata included a model for them.`;
});

function selectDate(date) {
  selectedDate.value = date;
}

function openDate(date) {
  selectedDate.value = date;
  detailOpen.value = true;
}

watch(
  () => [dateFilteredTurns.value.length, daily.value.at(-1)?.date],
  () => {
    const latest = daily.value.at(-1)?.date || '';
    if (!latest) {
      selectedDate.value = '';
      return;
    }
    if (!dateFilteredTurns.value.some((turn) => turn.date === selectedDate.value)) {
      selectedDate.value = latest;
    }
  },
  { immediate: true }
);

function tooltipText(item) {
  return [
    item.date,
    `input: ${formatTokens(item.inputTokens)}`,
    `cache: ${formatTokens(item.cacheTokens)}`,
    `output: ${formatTokens(item.outputTokens)}`,
    `total: ${formatTokens(item.totalTokens)}`
  ].join('\n');
}

function closeDrawer() {
  detailOpen.value = false;
}
</script>

<template>
  <main class="shell">
    <section class="hero">
      <div>
        <p class="eyebrow">Local Codex Usage</p>
        <h1>Usage dashboard</h1>
        <p class="lede">Read `~/.codex` locally, group by day, model, and project, and inspect question-level token usage.</p>
      </div>
      <div class="controls">
        <label>
          Root path
          <input v-model="rootPath" type="text" spellcheck="false" />
        </label>
        <button @click="loadData">Refresh</button>
      </div>
    </section>

    <p v-if="loading" class="state">Loading usage data...</p>
    <p v-else-if="error" class="state error">{{ error }}</p>

    <template v-else>
      <section class="filters">
        <div class="filter-group">
          <button class="pill" :class="{ active: rangePreset === 'last30' }" @click="rangePreset = 'last30'">Last 30 days</button>
          <button class="pill" :class="{ active: rangePreset === 'last7' }" @click="rangePreset = 'last7'">Last 7 days</button>
          <button class="pill" :class="{ active: rangePreset === 'today' }" @click="rangePreset = 'today'">Today</button>
          <button class="pill" :class="{ active: rangePreset === 'lastday' }" @click="rangePreset = 'lastday'">Last day</button>
          <button class="pill" :class="{ active: rangePreset === 'custom' }" @click="rangePreset = 'custom'">Custom</button>
        </div>
        <label>
          Model
          <select v-model="modelFilter">
            <option value="">All models</option>
            <option v-for="item in modelSummaries" :key="item.model" :value="item.model">
              {{ item.model }}
            </option>
          </select>
        </label>
        <label>
          Project
          <select v-model="projectFilter">
            <option value="">All projects</option>
            <option v-for="item in projectSummaries" :key="item.projectPath" :value="item.projectPath">
              {{ item.projectName }}
            </option>
          </select>
        </label>
        <label v-if="rangePreset === 'custom'">
          From
          <input v-model="fromDate" type="date" />
        </label>
        <label v-if="rangePreset === 'custom'">
          To
          <input v-model="toDate" type="date" />
        </label>
      </section>

      <p v-if="modelUnknownMessage" class="note">{{ modelUnknownMessage }}</p>

      <section class="cards">
        <article class="card">
          <span>Last day</span>
          <strong>{{ formatTokens(dashboard.lastDay.totalTokens) }}</strong>
          <small>{{ dashboard.lastDay.questionCount }} questions</small>
        </article>
        <article class="card">
          <span>Last 7 days</span>
          <strong>{{ formatTokens(dashboard.lastWeek.totalTokens) }}</strong>
          <small>{{ dashboard.lastWeek.questionCount }} questions</small>
        </article>
        <article class="card">
          <span>Last 30 days</span>
          <strong>{{ formatTokens(dashboard.lastMonth.totalTokens) }}</strong>
          <small>{{ dashboard.lastMonth.questionCount }} questions</small>
        </article>
      </section>

      <section class="panel">
        <div class="panel-head">
          <h2>Daily usage</h2>
          <p>{{ rangeLabel }} · input, cache, output, and total tokens by day.</p>
        </div>
        <div class="chart" v-if="daily.length">
          <button
            v-for="item in daily"
            :key="item.date"
            class="day"
            :class="{ active: selectedDate === item.date }"
            @click="selectDate(item.date)"
            @dblclick="openDate(item.date)"
            :title="tooltipText(item)"
            :aria-label="tooltipText(item)"
          >
            <div class="bars">
              <span class="bar input" :style="{ height: `${Math.max(8, (item.inputTokens / chartMax) * 100)}%` }"></span>
              <span class="bar cache" :style="{ height: `${Math.max(8, (item.cacheTokens / chartMax) * 100)}%` }"></span>
              <span class="bar output" :style="{ height: `${Math.max(8, (item.outputTokens / chartMax) * 100)}%` }"></span>
              <span class="bar total" :style="{ height: `${Math.max(8, (item.totalTokens / chartMax) * 100)}%` }"></span>
            </div>
            <span class="day-label">{{ item.date }}</span>
          </button>
        </div>
        <p v-else class="empty">No data found for the current selection.</p>
      </section>

      <section class="panel">
        <div class="panel-head">
          <h2>Model and project</h2>
          <p>Filtered summaries based on the current selection.</p>
        </div>
        <div class="summary-grid">
          <div class="summary-list">
            <div v-for="item in modelSummaries" :key="item.model" class="summary-row">
              <strong>{{ item.model }}</strong>
              <span>{{ formatTokens(item.totalTokens) }} total</span>
            </div>
          </div>
          <div class="summary-list">
            <div v-for="item in projectSummaries" :key="item.projectPath" class="summary-row">
              <strong>{{ item.projectName }}</strong>
              <span>{{ formatTokens(item.totalTokens) }} total</span>
            </div>
          </div>
        </div>
      </section>
    </template>

    <button v-if="detailOpen" class="backdrop" aria-label="Close detail drawer" @click="closeDrawer"></button>
    <aside class="drawer" :class="{ open: detailOpen }">
      <div class="drawer-head">
        <div>
          <p class="eyebrow">Detail</p>
          <h2>{{ selectedDate || 'No day selected' }}</h2>
        </div>
        <button class="drawer-close" @click="closeDrawer">Close</button>
      </div>
      <div v-if="selectedTurns.length" class="turn-list">
        <div v-for="turn in selectedTurns" :key="turn.id" class="turn">
          <div class="turn-top">
            <strong>{{ turn.question }}</strong>
            <span>{{ turn.projectName }}</span>
          </div>
          <div class="turn-workdir">
            <span>工作目錄</span>
            <code>{{ turn.projectPath }}</code>
          </div>
          <div class="turn-meta">
            <span>{{ turn.model }}</span>
            <span>input {{ formatTokens(turn.inputTokens) }}</span>
            <span>cache {{ formatTokens(turn.cacheTokens) }}</span>
            <span>output {{ formatTokens(turn.outputTokens) }}</span>
            <span>total {{ formatTokens(turn.totalTokens) }}</span>
          </div>
        </div>
      </div>
      <p v-else class="empty">Double-click a bar to slide in the daily detail.</p>
    </aside>
  </main>
</template>

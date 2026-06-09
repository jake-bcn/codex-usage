import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadUsageViewModel } from './usage-service.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..', '..');
const clientDist = path.join(projectRoot, 'client', 'dist');
const defaultRoot = process.env.CODEX_USAGE_ROOT || process.env.HOME || process.cwd();
const port = Number(process.env.PORT || 4173);

function parseFilters(query) {
  return {
    model: typeof query.model === 'string' && query.model.trim() ? query.model.trim() : '',
    project: typeof query.project === 'string' && query.project.trim() ? query.project.trim() : '',
    date: typeof query.date === 'string' && query.date.trim() ? query.date.trim() : ''
  };
}

const app = express();

app.get('/api/usage-data', async (req, res) => {
  try {
    const root = typeof req.query.root === 'string' && req.query.root.trim() ? req.query.root.trim() : defaultRoot;
    const data = await loadUsageViewModel(root, parseFilters(req.query));
    res.json({ ok: true, ...data });
  } catch (error) {
    res.status(500).json({
      ok: false,
      error: error instanceof Error ? error.message : 'Failed to load usage data'
    });
  }
});

if (await (async () => {
  try {
    return (await import('node:fs/promises')).stat(clientDist).then((s) => s.isDirectory()).catch(() => false);
  } catch {
    return false;
  }
})()) {
  app.use(express.static(clientDist));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) {
      return next();
    }
    res.sendFile(path.join(clientDist, 'index.html'));
  });
}

app.listen(port, () => {
  console.log(`Codex usage dashboard running at http://localhost:${port}`);
});

export default app;

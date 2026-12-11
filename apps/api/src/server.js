import express from 'express';
import cors from 'cors';
import crypto from 'node:crypto';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { eventSchema } from './contracts.js';
import { createStore } from './store.js';
import { seedStore } from './seed.js';
import { loadConfig } from './config.js';
import { createAccessGate } from './accessGate.js';
import { fetchGitHubReviews, fetchLinearIssues, fetchLinearIssueStates } from './integrations.js';

export function createApp(options = {}) {
  const config = loadConfig(options.config || {});
  const store = options.store || createStore(config.databasePath, { taskStallHours: config.taskStallHours, agentQuietHours: config.agentQuietHours });
  const secret = config.webhookSecret;
  const keyId = config.webhookKeyId;
  const tolerance = config.webhookToleranceSeconds;
  if (options.seed !== false && process.env.SEED_DEMO !== 'false') seedStore(store);
  const app = express();
  app.use(cors({ origin: ['http://localhost:5173', 'http://127.0.0.1:5173'] }));
  app.use(createAccessGate({ password: config.dashboardPassword, nodeEnv: config.nodeEnv }));

  app.post('/api/v1/webhooks/agent-events', express.raw({ type: 'application/json', limit: '1mb' }), (req, res) => {
    const rawBody = req.body.toString('utf8');
    const timestamp = req.header('X-Webhook-Timestamp');
    const signature = req.header('X-Webhook-Signature') || '';
    if (req.header('X-Webhook-Key-Id') !== keyId || !timestamp) return res.status(401).json({ error: 'Unknown webhook key or missing timestamp' });
    if (Math.abs(Date.now() / 1000 - Number(timestamp)) > tolerance) return res.status(401).json({ error: 'Webhook timestamp is outside the replay window' });
    const expected = `v1=${crypto.createHmac('sha256', secret).update(`${timestamp}.${rawBody}`).digest('hex')}`;
    const valid = signature.length === expected.length && crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
    if (!valid) return res.status(401).json({ error: 'Invalid webhook signature' });
    let parsed;
    try { parsed = JSON.parse(rawBody); } catch { return res.status(400).json({ error: 'Malformed JSON' }); }
    const validation = eventSchema.safeParse(parsed);
    if (!validation.success) return res.status(400).json({ error: 'Invalid event', issues: validation.error.issues });
    const result = store.ingest(validation.data, rawBody);
    if (result.status === 'conflict') return res.status(409).json({ error: 'Event ID already exists with different content' });
    return res.status(result.status === 'duplicate' ? 200 : 202).json({ accepted: true, duplicate: result.status === 'duplicate', event_id: parsed.event_id, receipt_id: result.receiptId });
  });

  app.use(express.json({ limit: '1mb' }));
  app.get('/api/health', (_req, res) => res.json({ ok: true, database: 'sqlite', version: '0.3.1.1' }));
  app.get('/api/summary', (_req, res) => res.json(store.summary()));
  app.get('/api/tasks', (req, res) => res.json(store.listTasks({ view: req.query.view, search: req.query.search, status: req.query.status, agentId: req.query.agent_id })));
  app.get('/api/tasks/:taskId', (req, res) => {
    const task = store.getTask(req.params.taskId);
    return task ? res.json(task) : res.status(404).json({ error: 'Task not found' });
  });
  app.post('/api/tasks/:taskId/acknowledge', (req, res) => res.status(store.acknowledge(req.params.taskId) ? 200 : 404).json({ acknowledged: true }));
  app.get('/api/routines', (_req, res) => res.json(store.routines()));
  app.get('/api/agents', (_req, res) => res.json({ quietHours: config.agentQuietHours, agents: store.agents() }));
  app.get('/api/usage', (_req, res) => res.json({ latest: store.latestUsage() }));
  app.get('/api/needs-george', async (_req, res) => {
    const local = store.listTasks({ view: 'needs-george' });
    const linear = await fetchLinearIssues(config, options.fetchImpl);
    const states = await fetchLinearIssueStates(config, store.linearKeys(), options.fetchImpl);
    store.reconcileLinearIssues(states);
    res.json({ local, linear });
  });
  app.get('/api/integrations/github/reviews', async (_req, res) => res.json(await fetchGitHubReviews(config, options.fetchImpl)));
  app.post('/api/v1/snapshots/:id/close', (req, res) => {
    const { agent_id: agentId, task_ids: taskIds = [] } = req.body || {};
    if (!agentId || !Array.isArray(taskIds)) return res.status(400).json({ error: 'agent_id and task_ids are required' });
    res.json(store.closeSnapshot(req.params.id, agentId, taskIds));
  });
  app.get('/api/connection', (_req, res) => res.json({ endpoint: '/api/v1/webhooks/agent-events', keyId, schemaVersion: '2026-11-13', database: 'SQLite', auth: 'HMAC-SHA256', integrations: { linear: Boolean(config.linearApiKey), github: Boolean(config.githubToken) } }));
  app.post('/api/demo/generate', (req, res) => {
    const id = crypto.randomUUID().slice(0, 8);
    const statuses = ['completed', 'completed', 'running', 'waiting_for_human', 'failed'];
    const status = statuses[Math.floor(Math.random() * statuses.length)];
    const event = {
      schema_version: '2026-11-13', event_id: `evt_demo_${crypto.randomUUID()}`, event_type: `task.${status}`,
      occurred_at: new Date().toISOString(), sequence: 1, workspace_id: 'wrk_twiniti', task_id: `tsk_demo_${id}`,
      correlation_id: `run_demo_${id}`, source: { agent_id: 'grok-demo', agent_version: '2026.11.1', environment: 'local' },
      task: { routine_key: 'ad_hoc_analysis', routine_version: '1.0.0', title: `Ad hoc analysis ${id}`, tags: ['demo', 'generated'] },
      data: { status, summary: status === 'failed' ? 'Analysis failed while validating the source data.' : 'Generated locally to exercise the dashboard.', progress: { current: status === 'running' ? 2 : 4, total: 4 }, custom: { generated: true } }
    };
    store.ingest(event, JSON.stringify(event));
    res.status(201).json(event);
  });
  const webDist = config.webDistPath || resolve(dirname(fileURLToPath(import.meta.url)), '../../web/dist');
  if (existsSync(resolve(webDist, 'index.html'))) {
    app.use(express.static(webDist, { index: 'index.html' }));
    app.use((req, res, next) => {
      if (!['GET', 'HEAD'].includes(req.method) || req.path.startsWith('/api/')) return next();
      return res.sendFile(resolve(webDist, 'index.html'));
    });
  }
  return { app, store, config };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const { app, config } = createApp();
  const port = config.port;
  app.listen(port, () => console.log(`Observatory API listening on http://localhost:${port}`));
}


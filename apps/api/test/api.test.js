import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createStore } from '../src/store.js';
import { createApp } from '../src/server.js';
import { DEV_WEBHOOK_SECRET, validateConfig } from '../src/config.js';

const event = {
  schema_version: '2026-11-13', event_id: 'evt_test_1', event_type: 'task.started', occurred_at: '2026-11-13T10:00:00.000Z',
  sequence: 1, workspace_id: 'wrk_test', task_id: 'tsk_test_1', source: { agent_id: 'test-agent' },
  task: { routine_key: 'test_routine', title: 'Test projection', tags: [] }, data: { status: 'running', summary: 'Testing' }
};

test('ingestion is idempotent and rejects conflicting event IDs', () => {
  const store = createStore(':memory:');
  const body = JSON.stringify(event);
  assert.equal(store.ingest(event, body).status, 'accepted');
  assert.equal(store.ingest(event, body).status, 'duplicate');
  assert.equal(store.ingest({ ...event, data: { summary: 'changed' } }, JSON.stringify({ ...event, data: { summary: 'changed' } })).status, 'conflict');
  assert.equal(store.summary().totalEvents, 1);
});

test('out-of-order events rebuild the task projection', () => {
  const store = createStore(':memory:');
  const completed = { ...event, event_id: 'evt_test_2', event_type: 'task.completed', sequence: 2, occurred_at: '2026-11-13T10:05:00.000Z', data: { status: 'completed', summary: 'Done' } };
  store.ingest(completed, JSON.stringify(completed));
  store.ingest(event, JSON.stringify(event));
  const task = store.getTask(event.task_id);
  assert.equal(task.status, 'completed');
  assert.equal(task.events.length, 2);
  assert.equal(task.event_count, 2);
});

test('signature recipe matches documented HMAC format', () => {
  const timestamp = '1794589200';
  const body = JSON.stringify(event);
  const signature = `v1=${crypto.createHmac('sha256', 'secret').update(`${timestamp}.${body}`).digest('hex')}`;
  assert.match(signature, /^v1=[a-f0-9]{64}$/);
});

test('non-development startup rejects the default webhook secret', () => {
  assert.throws(() => validateConfig({ nodeEnv: 'production', webhookSecret: DEV_WEBHOOK_SECRET }), /Refusing to start/);
});

async function withServer(callback) {
  const store = createStore(':memory:');
  const { app } = createApp({ store, seed: false, config: { webhookSecret: 'new-production-secret-123', webhookKeyId: 'whk_test', nodeEnv: 'test', webhookToleranceSeconds: 300 } });
  const server = app.listen(0);
  await new Promise(resolve => server.once('listening', resolve));
  try { await callback(`http://127.0.0.1:${server.address().port}`); } finally { await new Promise(resolve => server.close(resolve)); }
}

function signedHeaders(body, secret, timestamp = String(Math.floor(Date.now() / 1000))) {
  return {
    'Content-Type': 'application/json',
    'X-Webhook-Key-Id': 'whk_test',
    'X-Webhook-Timestamp': timestamp,
    'X-Webhook-Signature': `v1=${crypto.createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex')}`
  };
}

test('old development secret is rejected after secret rotation', async () => withServer(async base => {
  const body = JSON.stringify(event);
  const response = await fetch(`${base}/api/v1/webhooks/agent-events`, { method: 'POST', headers: signedHeaders(body, 'local-development-secret-change-me'), body });
  assert.equal(response.status, 401);
}));

test('stale webhook timestamp is rejected', async () => withServer(async base => {
  const body = JSON.stringify(event);
  const timestamp = String(Math.floor(Date.now() / 1000) - 600);
  const response = await fetch(`${base}/api/v1/webhooks/agent-events`, { method: 'POST', headers: signedHeaders(body, 'new-production-secret-123', timestamp), body });
  assert.equal(response.status, 401);
}));

test('active task becomes stalled after the configured threshold', () => {
  const store = createStore(':memory:', { taskStallHours: 72 });
  const stale = { ...event, event_id: 'evt_stale', task_id: 'tsk_stale', occurred_at: new Date(Date.now() - 73 * 3600000).toISOString() };
  store.ingest(stale, JSON.stringify(stale));
  assert.equal(store.getTask('tsk_stale').stalled, true);
});

test('completed task without receipt is flagged unverified', () => {
  const store = createStore(':memory:');
  const completed = { ...event, event_id: 'evt_unverified', task_id: 'tsk_unverified', event_type: 'task.completed', data: { status: 'completed', summary: 'Done', custom: {} } };
  store.ingest(completed, JSON.stringify(completed));
  assert.equal(store.getTask('tsk_unverified').unverified, true);
  const verified = { ...completed, event_id: 'evt_verified', task_id: 'tsk_verified', data: { ...completed.data, custom: { receipt_url: 'https://example.com/receipt' } } };
  store.ingest(verified, JSON.stringify(verified));
  assert.equal(store.getTask('tsk_verified').unverified, false);
});

test('snapshot close cancels active tasks missing from the snapshot', () => {
  const store = createStore(':memory:');
  for (const id of ['one', 'two']) {
    const item = { ...event, event_id: `evt_${id}`, task_id: `tsk_${id}`, source: { agent_id: 'snapshot-agent' } };
    store.ingest(item, JSON.stringify(item));
  }
  const result = store.closeSnapshot('snap_2', 'snapshot-agent', ['tsk_one']);
  assert.equal(result.closedCount, 1);
  assert.equal(store.getTask('tsk_one').status, 'running');
  assert.equal(store.getTask('tsk_two').status, 'cancelled');
  assert.equal(store.getTask('tsk_two').closed_by_snapshot, 'snap_2');
});

const gatePassword = 'gate-test-password-123';
const basic = (password, user = 'dashboard') => ({ Authorization: `Basic ${Buffer.from(`${user}:${password}`).toString('base64')}` });

async function withGatedServer(callback, config = {}) {
  const store = createStore(':memory:');
  const { app } = createApp({ store, seed: false, config: { webhookSecret: 'new-production-secret-123', webhookKeyId: 'whk_test', nodeEnv: 'test', dashboardPassword: gatePassword, webDistPath: '/nonexistent-dist', ...config } });
  const server = app.listen(0);
  await new Promise(resolve => server.once('listening', resolve));
  try { await callback(`http://127.0.0.1:${server.address().port}`); } finally { await new Promise(resolve => server.close(resolve)); }
}

test('gate rejects read API requests without or with the wrong password', async () => withGatedServer(async base => {
  for (const path of ['/api/summary', '/api/tasks', '/api/connection', '/api/needs-george']) {
    assert.equal((await fetch(`${base}${path}`)).status, 401, path);
  }
  const wrong = await fetch(`${base}/api/summary`, { headers: basic('wrong-password-000') });
  assert.equal(wrong.status, 401);
  assert.match(wrong.headers.get('www-authenticate') || '', /^Basic /);
}));

test('gate rejects unauthenticated writes', async () => withGatedServer(async base => {
  assert.equal((await fetch(`${base}/api/demo/generate`, { method: 'POST' })).status, 401);
  assert.equal((await fetch(`${base}/api/tasks/tsk_test_1/acknowledge`, { method: 'POST' })).status, 401);
  assert.equal((await fetch(`${base}/api/v1/snapshots/s1/close`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"agent_id":"a"}' })).status, 401);
}));

test('gate allows read API requests with the shared password', async () => withGatedServer(async base => {
  assert.equal((await fetch(`${base}/api/summary`, { headers: basic(gatePassword) })).status, 200);
  assert.equal((await fetch(`${base}/api/summary`, { headers: basic(gatePassword, '') })).status, 200);
}));

test('gate leaves the health check and the HMAC-signed webhook reachable', async () => withGatedServer(async base => {
  assert.equal((await fetch(`${base}/api/health`)).status, 200);
  const body = JSON.stringify(event);
  const signed = await fetch(`${base}/api/v1/webhooks/agent-events`, { method: 'POST', headers: signedHeaders(body, 'new-production-secret-123'), body });
  assert.equal(signed.status, 202);
  const unsigned = await fetch(`${base}/api/v1/webhooks/agent-events`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
  assert.equal(unsigned.status, 401);
  assert.equal(unsigned.headers.get('www-authenticate'), null);
}));

test('gate protects the built web UI and serves it with the password', async () => {
  const { mkdtempSync, writeFileSync, mkdirSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const dist = mkdtempSync(join(tmpdir(), 'obs-dist-'));
  mkdirSync(join(dist, 'assets'));
  writeFileSync(join(dist, 'index.html'), '<!doctype html><title>ui</title>');
  writeFileSync(join(dist, 'assets', 'app.js'), 'console.log(1)');
  await withGatedServer(async base => {
    for (const path of ['/', '/assets/app.js', '/workflows']) assert.equal((await fetch(`${base}${path}`)).status, 401, path);
    const index = await fetch(`${base}/`, { headers: basic(gatePassword) });
    assert.equal(index.status, 200);
    assert.match(await index.text(), /<title>ui<\/title>/);
    assert.equal((await fetch(`${base}/assets/app.js`, { headers: basic(gatePassword) })).status, 200);
    const spa = await fetch(`${base}/workflows`, { headers: basic(gatePassword) });
    assert.equal(spa.status, 200);
    assert.equal((await fetch(`${base}/api/does-not-exist`, { headers: basic(gatePassword) })).status, 404);
  }, { webDistPath: dist });
});

test('gate is off when no password is configured outside production, and production refuses to start without one', async () => {
  await withServer(async base => { assert.equal((await fetch(`${base}/api/summary`)).status, 200); });
  const { createAccessGate } = await import('../src/accessGate.js');
  assert.throws(() => createAccessGate({ password: '', nodeEnv: 'production' }), /DASHBOARD_PASSWORD must be set/);
  assert.throws(() => createAccessGate({ password: 'short', nodeEnv: 'production' }), /at least 12/);
});


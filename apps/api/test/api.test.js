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


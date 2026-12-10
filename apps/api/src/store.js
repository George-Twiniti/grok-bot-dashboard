import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import crypto from 'node:crypto';
import { statusByEvent } from './contracts.js';

export function createStore(databasePath = process.env.DATABASE_PATH || './data/observatory.db', options = {}) {
  const fullPath = databasePath === ':memory:' ? databasePath : resolve(databasePath);
  if (fullPath !== ':memory:') mkdirSync(dirname(fullPath), { recursive: true });
  const db = new DatabaseSync(fullPath);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  db.exec(`
    CREATE TABLE IF NOT EXISTS event_journal (
      event_id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL,
      task_id TEXT NOT NULL,
      event_type TEXT NOT NULL,
      sequence INTEGER NOT NULL,
      occurred_at TEXT NOT NULL,
      received_at TEXT NOT NULL,
      body_hash TEXT NOT NULL,
      payload TEXT NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_event_workspace_id ON event_journal(workspace_id, event_id);
    CREATE INDEX IF NOT EXISTS idx_event_task_sequence ON event_journal(task_id, sequence);
    CREATE TABLE IF NOT EXISTS tasks (
      task_id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL,
      routine_key TEXT NOT NULL,
      routine_version TEXT,
      title TEXT NOT NULL,
      status TEXT NOT NULL,
      summary TEXT,
      agent_id TEXT NOT NULL,
      tags TEXT NOT NULL DEFAULT '[]',
      custom TEXT NOT NULL DEFAULT '{}',
      progress_current REAL,
      progress_total REAL,
      started_at TEXT,
      ended_at TEXT,
      last_event_at TEXT NOT NULL,
      last_sequence INTEGER NOT NULL,
      event_count INTEGER NOT NULL DEFAULT 0,
      acknowledged_at TEXT,
      source_url TEXT,
      receipt_url TEXT,
      linear_key TEXT,
      snapshot_id TEXT,
      closed_by_snapshot TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status, last_event_at DESC);
    CREATE TABLE IF NOT EXISTS usage_events (
      event_id TEXT PRIMARY KEY,
      agent_id TEXT NOT NULL,
      occurred_at TEXT NOT NULL,
      weekly_pct REAL,
      on_demand_usd REAL,
      on_demand_cap_usd REAL,
      bot_share TEXT NOT NULL DEFAULT '{}'
    );
  `);
  for (const [name, type] of [['receipt_url','TEXT'],['linear_key','TEXT'],['snapshot_id','TEXT'],['closed_by_snapshot','TEXT']]) {
    const columns = db.prepare('PRAGMA table_info(tasks)').all();
    if (!columns.some(column => column.name === name)) db.exec(`ALTER TABLE tasks ADD COLUMN ${name} ${type}`);
  }

  const insertEvent = db.prepare(`INSERT INTO event_journal
    (event_id, workspace_id, task_id, event_type, sequence, occurred_at, received_at, body_hash, payload)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const getEvent = db.prepare('SELECT body_hash FROM event_journal WHERE event_id = ?');
  const getTask = db.prepare('SELECT * FROM tasks WHERE task_id = ?');

  function ingest(event, rawBody) {
    const bodyHash = crypto.createHash('sha256').update(rawBody).digest('hex');
    const existing = getEvent.get(event.event_id);
    if (existing) {
      if (existing.body_hash !== bodyHash) return { status: 'conflict' };
      return { status: 'duplicate' };
    }
    const receivedAt = new Date().toISOString();
    db.exec('BEGIN IMMEDIATE');
    try {
      insertEvent.run(event.event_id, event.workspace_id, event.task_id, event.event_type, event.sequence, event.occurred_at, receivedAt, bodyHash, rawBody);
      if (event.event_type.startsWith('usage.')) projectUsage(event);
      else project(event);
      db.exec('COMMIT');
      return { status: 'accepted', receiptId: `rcp_${crypto.randomUUID()}` };
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  function project(event) {
    const current = getTask.get(event.task_id);
    if (current && event.sequence < current.last_sequence) return rebuildTask(event.task_id);
    const derivedStatus = statusByEvent[event.event_type] || event.data.status || current?.status || 'running';
    const startedAt = current?.started_at || (event.event_type === 'task.started' ? event.occurred_at : null);
    const endedAt = ['completed', 'failed', 'cancelled'].includes(derivedStatus) ? event.occurred_at : (current?.ended_at ?? null);
    const values = {
      taskId: event.task_id,
      workspaceId: event.workspace_id,
      routineKey: event.task.routine_key,
      routineVersion: event.task.routine_version || null,
      title: event.task.title,
      status: derivedStatus,
      summary: event.data.summary || current?.summary || '',
      agentId: event.source.agent_id,
      tags: JSON.stringify(event.task.tags || []),
      custom: JSON.stringify(event.data.custom || JSON.parse(current?.custom || '{}')),
      progressCurrent: event.data.progress?.current ?? current?.progress_current ?? null,
      progressTotal: event.data.progress?.total ?? current?.progress_total ?? null,
      startedAt,
      endedAt,
      lastEventAt: event.occurred_at,
      lastSequence: event.sequence,
      sourceUrl: event.source.session_url || current?.source_url || null
      ,receiptUrl: event.data.custom?.receipt_url || current?.receipt_url || null
      ,linearKey: event.data.custom?.linear_key || current?.linear_key || null
      ,snapshotId: event.data.custom?.snapshot_id || current?.snapshot_id || null
    };
    db.prepare(`INSERT INTO tasks
      (task_id, workspace_id, routine_key, routine_version, title, status, summary, agent_id, tags, custom,
       progress_current, progress_total, started_at, ended_at, last_event_at, last_sequence, event_count, source_url,
       receipt_url, linear_key, snapshot_id)
      VALUES (@taskId, @workspaceId, @routineKey, @routineVersion, @title, @status, @summary, @agentId, @tags, @custom,
       @progressCurrent, @progressTotal, @startedAt, @endedAt, @lastEventAt, @lastSequence, 1, @sourceUrl,
       @receiptUrl, @linearKey, @snapshotId)
      ON CONFLICT(task_id) DO UPDATE SET
       routine_key=excluded.routine_key, routine_version=excluded.routine_version, title=excluded.title,
       status=excluded.status, summary=excluded.summary, agent_id=excluded.agent_id, tags=excluded.tags,
       custom=excluded.custom, progress_current=excluded.progress_current, progress_total=excluded.progress_total,
       started_at=COALESCE(tasks.started_at, excluded.started_at), ended_at=excluded.ended_at,
       last_event_at=excluded.last_event_at, last_sequence=excluded.last_sequence,
       event_count=tasks.event_count + 1, source_url=COALESCE(excluded.source_url, tasks.source_url),
       receipt_url=COALESCE(excluded.receipt_url, tasks.receipt_url), linear_key=COALESCE(excluded.linear_key, tasks.linear_key),
       snapshot_id=COALESCE(excluded.snapshot_id, tasks.snapshot_id)`).run(values);
  }

  function projectUsage(event) {
    const metrics = event.data.metrics || {};
    db.prepare(`INSERT OR REPLACE INTO usage_events
      (event_id, agent_id, occurred_at, weekly_pct, on_demand_usd, on_demand_cap_usd, bot_share)
      VALUES (?, ?, ?, ?, ?, ?, ?)`).run(event.event_id, event.source.agent_id, event.occurred_at,
      metrics.weekly_pct ?? null, metrics.on_demand_usd ?? null, metrics.on_demand_cap_usd ?? null,
      JSON.stringify(event.data.custom?.bot_share || event.data.bot_share || {}));
  }

  function rebuildTask(taskId) {
    const events = db.prepare('SELECT payload FROM event_journal WHERE task_id = ? ORDER BY sequence, occurred_at, event_id').all(taskId);
    db.prepare('DELETE FROM tasks WHERE task_id = ?').run(taskId);
    for (const row of events) project(JSON.parse(row.payload));
  }

  function hydrate(row) {
    if (!row) return null;
    const stallHours = Number(options.taskStallHours || process.env.TASK_STALL_HOURS || 72);
    const active = ['queued', 'running', 'waiting_for_external', 'waiting_for_human', 'blocked'].includes(row.status);
    return {
      ...row,
      tags: JSON.parse(row.tags || '[]'),
      custom: JSON.parse(row.custom || '{}'),
      progress: row.progress_total ? { current: row.progress_current, total: row.progress_total } : null,
      stalled: active && Date.now() - new Date(row.last_event_at).getTime() > stallHours * 3600000,
      unverified: row.status === 'completed' && !row.receipt_url
    };
  }

  return {
    db,
    ingest,
    listTasks({ view = 'all', search = '', status = '', agentId = '' } = {}) {
      const params = {};
      const clauses = [];
      if (view === 'inbox') clauses.push("status IN ('failed','blocked','waiting_for_human') AND acknowledged_at IS NULL");
      if (view === 'live') clauses.push("status IN ('queued','running','waiting_for_external','waiting_for_human','blocked')");
      if (view === 'history') clauses.push("status IN ('completed','failed','cancelled')");
      if (view === 'needs-george') clauses.push("(status = 'waiting_for_human' OR tags LIKE '%needs-george%')");
      if (status) { clauses.push('status = @status'); params.status = status; }
      if (agentId) { clauses.push('agent_id = @agentId'); params.agentId = agentId; }
      if (search) { clauses.push('(title LIKE @search OR summary LIKE @search OR routine_key LIKE @search)'); params.search = `%${search}%`; }
      const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
      const order = view === 'needs-george' ? 'COALESCE(started_at, last_event_at) ASC' : 'last_event_at DESC';
      return db.prepare(`SELECT * FROM tasks ${where} ORDER BY ${order}`).all(params).map(hydrate);
    },
    getTask(taskId) {
      const task = hydrate(getTask.get(taskId));
      if (!task) return null;
      task.events = db.prepare('SELECT event_id, event_type, sequence, occurred_at, payload FROM event_journal WHERE task_id = ? ORDER BY sequence, occurred_at').all(taskId).map(row => ({ ...row, payload: JSON.parse(row.payload) }));
      return task;
    },
    acknowledge(taskId) {
      return db.prepare("UPDATE tasks SET acknowledged_at = datetime('now') WHERE task_id = ?").run(taskId).changes > 0;
    },
    summary() {
      const counts = db.prepare('SELECT status, COUNT(*) count FROM tasks GROUP BY status').all();
      const totalEvents = db.prepare('SELECT COUNT(*) count FROM event_journal').get().count;
      const today = db.prepare("SELECT COUNT(*) count FROM tasks WHERE ended_at >= datetime('now', '-1 day') AND status = 'completed'").get().count;
      const needsReview = db.prepare("SELECT COUNT(*) count FROM tasks WHERE status IN ('failed','blocked','waiting_for_human') AND acknowledged_at IS NULL").get().count;
      return { counts: Object.fromEntries(counts.map(x => [x.status, x.count])), totalEvents, completedToday: today, needsReview };
    },
    routines() {
      const rows = db.prepare(`SELECT routine_key, COUNT(*) total,
        SUM(CASE WHEN status='completed' THEN 1 ELSE 0 END) completed,
        SUM(CASE WHEN status='failed' THEN 1 ELSE 0 END) failed,
        AVG(CASE WHEN ended_at IS NOT NULL AND started_at IS NOT NULL THEN (julianday(ended_at)-julianday(started_at))*86400000 END) avg_duration_ms,
        MAX(last_event_at) last_run_at FROM tasks WHERE tags LIKE '%routine%' GROUP BY routine_key ORDER BY total DESC`).all();
      return rows.map(row => {
        const latest = hydrate(db.prepare("SELECT * FROM tasks WHERE routine_key = ? AND tags LIKE '%routine%' ORDER BY last_event_at DESC LIMIT 1").get(row.routine_key));
        return { ...row, last_result: latest?.status, next_run: latest?.custom?.next_run || null, last_task_id: latest?.task_id };
      });
    },
    agents() {
      const quietHours = Number(options.agentQuietHours || process.env.AGENT_QUIET_HOURS || 12);
      return db.prepare(`SELECT agent_id, MAX(last_event_at) last_seen_at, COUNT(*) task_count,
        SUM(CASE WHEN status IN ('queued','running','waiting_for_external','waiting_for_human','blocked') THEN 1 ELSE 0 END) active_count
        FROM tasks GROUP BY agent_id ORDER BY last_seen_at DESC`).all().map(row => ({
          ...row,
          quiet: Date.now() - new Date(row.last_seen_at).getTime() > quietHours * 3600000,
          functions: db.prepare('SELECT DISTINCT routine_key FROM tasks WHERE agent_id = ? ORDER BY routine_key').all(row.agent_id).map(x => x.routine_key)
        }));
    },
    latestUsage() {
      const row = db.prepare('SELECT * FROM usage_events ORDER BY occurred_at DESC LIMIT 1').get();
      return row ? { ...row, bot_share: JSON.parse(row.bot_share || '{}') } : null;
    },
    closeSnapshot(snapshotId, agentId, presentTaskIds = []) {
      const placeholders = presentTaskIds.map(() => '?').join(',');
      const active = "status IN ('queued','running','waiting_for_external','waiting_for_human','blocked')";
      const sql = `UPDATE tasks SET status='cancelled', ended_at=datetime('now'), closed_by_snapshot=?
        WHERE agent_id=? AND ${active} ${presentTaskIds.length ? `AND task_id NOT IN (${placeholders})` : ''}`;
      const result = db.prepare(sql).run(snapshotId, agentId, ...presentTaskIds);
      return { snapshotId, agentId, closedCount: result.changes };
    },
    linearKeys() {
      return db.prepare('SELECT DISTINCT linear_key FROM tasks WHERE linear_key IS NOT NULL').all().map(x => x.linear_key);
    },
    reconcileLinearIssues(issues) {
      let closed = 0;
      for (const issue of issues) {
        if (['completed', 'canceled'].includes(issue.state?.type)) {
          closed += db.prepare("UPDATE tasks SET status='completed', ended_at=COALESCE(ended_at, datetime('now')) WHERE linear_key=? AND status NOT IN ('completed','cancelled')").run(issue.identifier).changes;
        }
      }
      return closed;
    },
    reset() {
      db.exec('DELETE FROM event_journal; DELETE FROM tasks; DELETE FROM usage_events;');
    }
  };
}


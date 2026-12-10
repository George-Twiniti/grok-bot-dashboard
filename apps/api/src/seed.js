const now = Date.now();
const usageEvent = {
  schema_version: '2026-11-13', event_id: 'evt_usage_demo_1', event_type: 'usage.reported', occurred_at: new Date(now).toISOString(),
  sequence: 1, workspace_id: 'wrk_twiniti', task_id: 'usage_grok', source: { agent_id: 'grok-primary', environment: 'local' },
  data: { metrics: { weekly_pct: 64, on_demand_usd: 18.4, on_demand_cap_usd: 50 }, custom: { bot_share: { 'grok-research': 42, 'grok-ops': 31, other: 27 } } }
};

const definitions = [
  { id: 'site-audit-114', routine: 'weekly_site_audit', title: 'Audit public websites', status: 'waiting_for_human', summary: '14 sites checked. Two accessibility regressions need review.', agent: 'grok-ops', mins: 38, progress: [14, 14], tags: ['routine', 'needs-george'], custom: { findings: 2, region: 'uk', next_run: new Date(now + 6 * 86400000).toISOString(), receipt_url: 'https://linear.app/twiniti/issue/TWI-1102' } },
  { id: 'research-882', routine: 'customer_research', title: 'Research Acme renewal account', status: 'running', summary: 'Reviewing recent product activity and open support themes.', agent: 'grok-research', mins: 12, progress: [3, 5], tags: [], custom: { account: 'Acme', sources: 8 } },
  { id: 'pipeline-227', routine: 'crm_pipeline_review', title: 'Review stalled enterprise deals', status: 'completed', summary: 'Found six stalled deals; three have no next action.', agent: 'grok-sales', mins: 22, progress: [42, 42], tags: ['routine'], custom: { deals_reviewed: 42, findings: 6, next_run: new Date(now + 86400000).toISOString() } },
  { id: 'docs-501', routine: 'documentation_sync', title: 'Synchronise release documentation', status: 'failed', summary: 'Stopped after the source repository rejected the credential.', agent: 'grok-docs', mins: 8, progress: [2, 6], tags: ['routine'], custom: { error_category: 'authentication', next_run: new Date(now + 86400000).toISOString() } },
  { id: 'market-310', routine: 'competitor_monitor', title: 'Monitor competitor product updates', status: 'completed', summary: 'Captured four notable changes across seven monitored products.', agent: 'grok-research', mins: 31, progress: [7, 7], tags: ['routine'], custom: { products: 7, findings: 4, receipt_url: 'https://example.com/reports/competitor-monitor', next_run: new Date(now + 7 * 86400000).toISOString() } },
  { id: 'data-743', routine: 'data_quality_scan', title: 'Scan CRM data quality', status: 'blocked', summary: 'Duplicate scan paused because the contacts export is unavailable.', agent: 'grok-data', mins: 46, progress: [1, 4], tags: [], custom: { blocker: 'export unavailable', linear_key: 'TWI-1102' } }
];

export function seedStore(store) {
  if (store.summary().totalEvents > 0) {
    store.db.exec(`
      UPDATE tasks SET tags='["demo","routine","needs-george"]' WHERE task_id='tsk_site-audit-114';
      UPDATE tasks SET tags='["demo","routine"]' WHERE task_id IN ('tsk_pipeline-227','tsk_docs-501','tsk_market-310');
      UPDATE tasks SET source_url='https://grok.com/', receipt_url='https://linear.app/twiniti/issue/TWI-1102' WHERE task_id='tsk_site-audit-114';
    `);
    if (!store.latestUsage()) store.ingest(usageEvent, JSON.stringify(usageEvent));
    return;
  }
  for (const def of definitions) {
    const startedAt = new Date(now - def.mins * 60000).toISOString();
    const base = {
      schema_version: '2026-11-13', workspace_id: 'wrk_twiniti', task_id: `tsk_${def.id}`,
      correlation_id: `run_${def.id}`, source: { agent_id: def.agent, agent_version: '2026.11.1', environment: 'local', session_url: 'https://grok.com/' },
      task: { routine_key: def.routine, routine_version: '1.0.0', title: def.title, tags: ['demo', ...(def.tags || [])] }
    };
    const started = { ...base, event_id: `evt_${def.id}_1`, event_type: 'task.started', occurred_at: startedAt, sequence: 1, data: { status: 'running', summary: `Started: ${def.title}`, progress: { current: 0, total: def.progress[1] }, custom: def.custom } };
    store.ingest(started, JSON.stringify(started));
    const eventType = `task.${def.status}`;
    const latest = { ...base, event_id: `evt_${def.id}_2`, event_type: eventType, occurred_at: new Date(def.status === 'running' ? now - 90000 : now - Math.max(1, def.mins / 4) * 60000).toISOString(), sequence: 2, data: { status: def.status, summary: def.summary, progress: { current: def.progress[0], total: def.progress[1] }, custom: def.custom } };
    store.ingest(latest, JSON.stringify(latest));
  }
  store.ingest(usageEvent, JSON.stringify(usageEvent));
}


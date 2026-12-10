import { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, AlertTriangle, Archive, Bot, Check, ChevronRight, CircleDot, ExternalLink, Github, Inbox, Layers3, Network, Plus, Radio, RefreshCw, Search, Settings2, Sparkles, UserRound, X } from 'lucide-react';
import WorkflowsView from './workflows/WorkflowsView.jsx';

const nav = [
  ['needs-george', 'Needs George', UserRound], ['inbox', 'Inbox', Inbox], ['live', 'Live', Radio], ['history', 'History', Archive], ['routines', 'Routines', Layers3], ['workflows', 'Workflows', Network], ['connections', 'Connections', Settings2]
];

const viewTitles = {
  'needs-george': ['Needs George', 'One place for decisions, issue reviews and pull requests.'],
  inbox: ['What needs attention', 'Review exceptions without following the chat stream.'],
  live: ['Work in progress', 'Current agent work and the latest reported step.'],
  history: ['Task history', 'Search completed, failed and cancelled work.'],
  routines: ['Routine intelligence', 'Understand which agent workflows are reliable and repeatable.'],
  workflows: ['Designed workflows', 'Team map and step-by-step playback for agreed bot flows.'],
  connections: ['Connections', 'Configure and test how agents report their work.']
};
const statusLabels = { waiting_for_human: 'Needs review', waiting_for_external: 'Waiting', running: 'Running', queued: 'Queued', failed: 'Failed', blocked: 'Blocked', completed: 'Completed', cancelled: 'Cancelled' };
const attention = new Set(['failed', 'blocked', 'waiting_for_human']);

async function api(path, options) {
  const response = await fetch(path, options);
  if (!response.ok) throw new Error((await response.json()).error || 'Request failed');
  return response.json();
}

function timeAgo(value) {
  const seconds = Math.max(1, Math.floor((Date.now() - new Date(value).getTime()) / 1000));
  if (seconds < 60) return `${seconds}s ago`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  return `${Math.floor(seconds / 86400)}d ago`;
}

function StatusBadge({ status }) {
  return <span className={`status status-${status}`}><span />{statusLabels[status] || status}</span>;
}

function Metric({ label, value, note, tone = '' }) {
  return <article className={`metric-card ${tone}`}><p>{label}</p><strong>{value}</strong><span>{note}</span></article>;
}

function TaskRow({ task, selected, onSelect }) {
  const pct = task.progress ? Math.min(100, Math.round(task.progress.current / task.progress.total * 100)) : null;
  return <button className={`task-row ${selected ? 'selected' : ''}`} onClick={() => onSelect(task.task_id)}>
    <span className={`task-signal ${attention.has(task.status) ? 'hot' : ''}`} />
    <span className="task-main"><span className="task-title-line"><strong>{task.title}</strong><StatusBadge status={task.status} />{task.stalled && <span className="warning-chip">Stalled</span>}{task.unverified && <span className="warning-chip">Unverified</span>}</span><span className="task-summary">{task.summary}</span><span className="task-meta">{task.routine_key.replaceAll('_', ' ')} · {task.agent_id} · {timeAgo(task.last_event_at)}{task.receipt_url ? ' · receipt attached' : ''}</span></span>
    <span className="task-progress">{pct !== null && <><span>{pct}%</span><i><b style={{ width: `${pct}%` }} /></i></>}<ChevronRight size={18} /></span>
  </button>;
}

function GroupedTasks({ tasks, selected, onSelect, grouped = true }) {
  const groups = grouped ? tasks.reduce((result, task) => ({ ...result, [task.agent_id]: [...(result[task.agent_id] || []), task] }), {}) : { tasks };
  return Object.entries(groups).map(([agentId, items]) => <div className="task-group" key={agentId}>{grouped && <div className="task-group-head"><Bot size={14} /><strong>{agentId}</strong><span>{items.length} tasks</span></div>}{items.map(task => <TaskRow key={task.task_id} task={task} selected={selected?.task_id === task.task_id} onSelect={onSelect} />)}</div>);
}

function Detail({ task, onClose, onAcknowledge }) {
  if (!task) return null;
  return <aside className="detail-panel">
    <div className="detail-head"><div><small>{task.routine_key.replaceAll('_', ' ')}</small><h2>{task.title}</h2></div><button className="icon-button" onClick={onClose} aria-label="Close detail"><X size={20} /></button></div>
    <div className="detail-status"><StatusBadge status={task.status} /><span>Last update {timeAgo(task.last_event_at)}</span></div>
    <section className="summary-callout"><Sparkles size={18} /><div><small>Agent summary</small><p>{task.summary}</p></div></section>
    {task.unverified && <div className="verification-warning"><AlertTriangle size={17} /><span>Completed without a receipt. Treat this result as unverified.</span></div>}
    {task.receipt_url && <a className="receipt-link" href={task.receipt_url} target="_blank" rel="noreferrer"><ExternalLink size={16} /> Open receipt</a>}
    {task.linear_key && <a className="receipt-link secondary" href={`https://linear.app/twiniti/issue/${task.linear_key}`} target="_blank" rel="noreferrer"><ExternalLink size={16} /> {task.linear_key} in Linear</a>}
    {attention.has(task.status) && !task.acknowledged_at && <button className="primary full" onClick={onAcknowledge}><Check size={17} /> Mark reviewed</button>}
    <div className="detail-grid"><div><small>Agent</small><strong>{task.agent_id}</strong></div><div><small>Events</small><strong>{task.event_count}</strong></div><div><small>Routine version</small><strong>{task.routine_version || '—'}</strong></div><div><small>Task ID</small><strong>{task.task_id.replace('tsk_', '')}</strong></div></div>
    <section className="custom-fields"><h3>Routine data</h3>{Object.entries(task.custom || {}).map(([key, value]) => <div key={key}><span>{key.replaceAll('_', ' ')}</span><strong>{String(value)}</strong></div>)}</section>
    <section className="timeline"><h3>Activity timeline</h3>{task.events.map(event => <div className="timeline-event" key={event.event_id}><span className={`timeline-dot ${event.event_type.includes('failed') ? 'error' : ''}`} /><div><strong>{event.event_type.replace('.', ' ')}</strong><p>{event.payload.data.summary || 'Event recorded'}</p><small>{new Date(event.occurred_at).toLocaleString()}</small></div></div>)}</section>
  </aside>;
}

function Routines({ routines }) {
  const max = Math.max(...routines.map(x => x.total), 1);
  return <div className="routines-grid">{routines.map(item => {
    const success = item.total ? Math.round(item.completed / item.total * 100) : 0;
    return <article className={`routine-card ${item.last_result === 'failed' ? 'failed-run' : ''}`} key={item.routine_key}><div className="routine-icon"><Layers3 size={20} /></div><div><small>ROUTINE</small><h3>{item.routine_key.replaceAll('_', ' ')}</h3></div><div className="routine-stats"><span><strong>{item.total}</strong> runs</span><span><strong>{success}%</strong> success</span><span><strong>{item.failed}</strong> failed</span></div><div className="bar"><i style={{ width: `${item.total / max * 100}%` }} /></div><p>Last {item.last_result} · {timeAgo(item.last_run_at)}{item.next_run ? ` · Next ${new Date(item.next_run).toLocaleDateString()}` : ''}</p></article>;
  })}</div>;
}

function AgentStrip({ agents, selected, onSelect, quietHours }) {
  return <section className="agent-strip"><button className={!selected ? 'selected' : ''} onClick={() => onSelect('')}><Bot size={17} /><span><strong>All agents</strong><small>{agents.length} reporting</small></span></button>{agents.map(agent => <button key={agent.agent_id} className={selected === agent.agent_id ? 'selected' : ''} onClick={() => onSelect(agent.agent_id)}><span className={`agent-orb ${agent.quiet ? 'quiet' : ''}`} /><span><strong>{agent.agent_id}</strong><small>{agent.quiet ? `Quiet ${quietHours}h+` : `Seen ${timeAgo(agent.last_seen_at)}`} · {agent.functions.length} functions</small></span><b>{agent.active_count}</b></button>)}</section>;
}

function RoutineHealth({ routines }) {
  if (!routines.length) return null;
  return <section className="routine-health"><span className="eyebrow">ROUTINE HEALTH</span>{routines.map(item => <div className={item.last_result === 'failed' ? 'failed' : ''} key={item.routine_key}><span /><strong>{item.routine_key.replaceAll('_', ' ')}</strong><small>{item.last_result} · {timeAgo(item.last_run_at)}</small>{item.next_run && <time>Next {new Date(item.next_run).toLocaleDateString()}</time>}</div>)}</section>;
}

function NeedsGeorge({ data, github, onOpen }) {
  return <div className="needs-layout"><section className="needs-lane"><div className="lane-title"><div><span className="eyebrow">PINNED LANE</span><h2>Agent tasks</h2></div><span>{data.local?.length || 0}</span></div>{data.local?.length ? data.local.map(task => <div className="needs-task" key={task.task_id}><TaskRow task={task} onSelect={onOpen} />{task.source_url && <a href={task.source_url} target="_blank" rel="noreferrer"><ExternalLink size={13} /> Source</a>}</div>) : <div className="mini-empty">No local tasks need George.</div>}</section><section className="external-lane"><div className="lane-title"><div><span className="eyebrow">READ-ONLY</span><h2>Linear</h2></div><span>{data.linear?.issues?.length || 0}</span></div>{!data.linear?.configured ? <div className="integration-note">Add LINEAR_API_KEY to apps/api/.env</div> : data.linear.error ? <div className="integration-error">{data.linear.error}</div> : data.linear.issues.map(issue => <a className="external-row" href={issue.url} target="_blank" rel="noreferrer" key={issue.identifier}><span><strong>{issue.identifier} · {issue.title}</strong><small>{issue.assignee?.name || 'Unassigned'} · {issue.state.name}</small></span><ExternalLink size={15} /></a>)}</section><section className="external-lane github-lane"><div className="lane-title"><div><span className="eyebrow">REVIEW QUEUE</span><h2>GitHub</h2></div><Github size={18} /></div>{!github?.configured ? <div className="integration-note">Add GITHUB_TOKEN to apps/api/.env</div> : github.error ? <div className="integration-error">{github.error}</div> : github.repos.flatMap(group => group.prs.map(pr => <a className="external-row" href={pr.url} target="_blank" rel="noreferrer" key={`${group.repo}-${pr.number}`}><span><strong>{group.repo} #{pr.number} · {pr.title}</strong><small>{pr.author} · checks {pr.checks}</small></span><ExternalLink size={15} /></a>))}</section></div>;
}

function UsageCard({ usage }) {
  if (!usage) return <Metric label="Usage" value="—" note="no usage events yet" />;
  const cap = usage.on_demand_cap_usd || 0;
  return <article className="metric-card usage-card"><p>Weekly usage</p><strong>{usage.weekly_pct ?? 0}%</strong><span>${usage.on_demand_usd ?? 0} of ${cap} on-demand</span><i><b style={{ width: `${Math.min(100, usage.weekly_pct || 0)}%` }} /></i></article>;
}

function Connections({ connection, onGenerate, generating }) {
  return <div className="connection-layout"><section className="connection-card"><div className="connection-top"><div className="connection-icon"><Activity /></div><div><span className="eyebrow">ACTIVE CONNECTION</span><h2>Grok Bot webhook</h2><p>Signed event ingestion for the local Twiniti workspace.</p></div><span className="online">Online</span></div><div className="connection-details"><div><small>Endpoint</small><code>{connection?.endpoint}</code></div><div><small>Authentication</small><strong>{connection?.auth}</strong></div><div><small>Key ID</small><code>{connection?.keyId}</code></div><div><small>Schema</small><strong>{connection?.schemaVersion}</strong></div><div><small>Storage</small><strong>{connection?.database}</strong></div></div></section><section className="test-card"><Sparkles size={28} /><h2>Exercise the pipeline</h2><p>Create a realistic local task event and watch it flow through SQLite into the dashboard.</p><button className="primary" onClick={onGenerate} disabled={generating}>{generating ? <RefreshCw className="spin" size={17} /> : <Plus size={17} />} Generate test task</button></section></div>;
}

export default function App() {
  const [view, setView] = useState('inbox');
  const [tasks, setTasks] = useState([]);
  const [summary, setSummary] = useState({ counts: {}, totalEvents: 0, completedToday: 0 });
  const [routines, setRoutines] = useState([]);
  const [connection, setConnection] = useState(null);
  const [agents, setAgents] = useState({ agents: [], quietHours: 12 });
  const [agentFilter, setAgentFilter] = useState('');
  const [needsGeorge, setNeedsGeorge] = useState({ local: [], linear: { configured: false, issues: [] } });
  const [github, setGithub] = useState({ configured: false, repos: [] });
  const [usage, setUsage] = useState(null);
  const [selected, setSelected] = useState(null);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const taskView = ['inbox', 'live', 'history'].includes(view) ? view : 'all';
      const [taskData, summaryData, routineData, connectionData, agentData, needsData, githubData, usageData] = await Promise.all([
        api(`/api/tasks?view=${taskView}&search=${encodeURIComponent(search)}&agent_id=${encodeURIComponent(agentFilter)}`), api('/api/summary'), api('/api/routines'), api('/api/connection'), api('/api/agents'), api('/api/needs-george'), api('/api/integrations/github/reviews'), api('/api/usage')
      ]);
      setTasks(taskData); setSummary(summaryData); setRoutines(routineData); setConnection(connectionData); setAgents(agentData); setNeedsGeorge(needsData); setGithub(githubData); setUsage(usageData.latest); setError('');
    } catch (e) { setError(e.message); } finally { setLoading(false); }
  }, [view, search, agentFilter]);

  useEffect(() => { const id = setTimeout(load, 120); return () => clearTimeout(id); }, [load]);
  const selectedTask = useMemo(() => selected && tasks.find(x => x.task_id === selected), [selected, tasks]);
  useEffect(() => { if (selected && !selectedTask) api(`/api/tasks/${selected}`).then(setSelected).catch(() => setSelected(null)); }, []);
  async function openTask(id) { setSelected(await api(`/api/tasks/${id}`)); }
  async function acknowledge() { await api(`/api/tasks/${selected.task_id}/acknowledge`, { method: 'POST' }); setSelected({ ...selected, acknowledged_at: new Date().toISOString() }); load(); }
  async function generate() { setGenerating(true); await api('/api/demo/generate', { method: 'POST' }); setGenerating(false); setView('live'); load(); }
  const inboxCount = summary.needsReview ?? ((summary.counts.failed || 0) + (summary.counts.blocked || 0) + (summary.counts.waiting_for_human || 0));

  return <div className="app-shell">
    <aside className="sidebar"><div className="brand"><div className="brand-mark"><CircleDot /></div><div><strong>Task Observatory</strong><span>Grok Bot operations</span></div></div><nav>{nav.map(([id, label, Icon]) => <button key={id} className={view === id ? 'active' : ''} onClick={() => { setView(id); setSelected(null); }}><Icon size={18} /><span>{label}</span>{id === 'inbox' && inboxCount > 0 && <b>{inboxCount}</b>}{id === 'needs-george' && (needsGeorge.local?.length || 0) > 0 && <b>{needsGeorge.local.length}</b>}{id === 'live' && <i />}</button>)}</nav><div className="sidebar-foot"><div className="agent-status"><span /><div><strong>Agent network</strong><small>{agents.agents.filter(x => !x.quiet).length} active · {agents.agents.filter(x => x.quiet).length} quiet</small></div></div><span className="version">Morning edition · 0.3.0.0</span></div></aside>
    <main><header><div><span className="eyebrow">OPERATIONS / {view.toUpperCase()}</span><h1>{viewTitles[view]?.[0] || view}</h1><p>{viewTitles[view]?.[1] || ''}</p></div>{view !== 'workflows' && <button className="icon-button refresh" onClick={load} title="Refresh"><RefreshCw size={18} /></button>}</header>
      {error && <div className="error-banner"><AlertTriangle size={18} />{error}</div>}
      {['inbox','live','history'].includes(view) && <><section className="metrics"><Metric label="Needs review" value={inboxCount} note="unacknowledged exceptions" tone="attention" /><Metric label="Running now" value={summary.counts.running || 0} note="active agent tasks" /><Metric label="Completed today" value={summary.completedToday} note="finished in 24 hours" /><UsageCard usage={usage} /></section><RoutineHealth routines={routines} /><div className="operations-workspace"><AgentStrip agents={agents.agents} selected={agentFilter} onSelect={setAgentFilter} quietHours={agents.quietHours} /><section className="work-panel"><div className="work-toolbar"><div className="search"><Search size={18} /><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search task, routine or summary" /></div><span>{tasks.length} tasks</span></div><div className="task-list">{loading ? <div className="empty"><RefreshCw className="spin" /><p>Loading observatory…</p></div> : tasks.length ? <GroupedTasks tasks={tasks} selected={selected} onSelect={openTask} grouped={!agentFilter} /> : <div className="empty"><Check size={34} /><h3>All clear</h3><p>No tasks match this view.</p></div>}</div></section></div></>}
      {view === 'needs-george' && <NeedsGeorge data={needsGeorge} github={github} onOpen={openTask} />}
      {view === 'routines' && <Routines routines={routines} />}
      {view === 'workflows' && <WorkflowsView />}
      {view === 'connections' && <Connections connection={connection} onGenerate={generate} generating={generating} />}
    </main>
    {selected && <Detail task={selected} onClose={() => setSelected(null)} onAcknowledge={acknowledge} />}
  </div>;
}


import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ChevronLeft, ChevronRight, Pause, Play, Network, GitBranch } from 'lucide-react';
import WorkflowVisualizer from './WorkflowVisualizer.jsx';
import flowCatalog from './flows.json';
import { outgoingEdges, validateWorkflowCatalog, workflowEntrySteps } from './workflowValidation';

const actorById = Object.fromEntries(flowCatalog.actors.map((actor) => [actor.id, actor]));
const gateById = Object.fromEntries(flowCatalog.gates.map((gate) => [gate.id, gate]));
const triggerById = Object.fromEntries(flowCatalog.triggers.map((trigger) => [trigger.id, trigger]));
const toolById = Object.fromEntries(flowCatalog.tools.map((tool) => [tool.id, tool]));
const validation = validateWorkflowCatalog(flowCatalog);

const TEAM_GROUPS = [
  { id: 'core', label: 'Engineering', members: ['harry', 'cursor-cloud', 'engineering'] },
  { id: 'content', label: 'Content & research', members: ['don', 'faye', 'customer', 'weekly-ai'] },
  { id: 'gtm', label: 'Go to market', members: ['seo-desk', 'aeo', 'lane', 'pete', 'peggy'] },
  { id: 'ops', label: 'Finance & legal', members: ['fin', 'legal'] },
  { id: 'clients', label: 'Client bots', members: ['client-a-cto', 'client-b-cto', 'client-a-bug-bot', 'client-a-test-shopper'] },
  { id: 'utils', label: 'Utilities', members: ['dr-eggbot', 'linear-product-ops', 'disk-saver'] }
];

function actorKindClass(kind) {
  switch (kind) {
    case 'human': return 'wf-actor-human';
    case 'external_agent': return 'wf-actor-external';
    case 'group_chat': return 'wf-actor-group';
    default: return 'wf-actor-bot';
  }
}

function MotionSafeLines({ className, children }) {
  return <div className={className}>{children}</div>;
}

function TeamMap({ hidePeripheral }) {
  const hidden = hidePeripheral ? new Set(flowCatalog.teamMap.hideWhenFiltered) : new Set();
  const handoffs = flowCatalog.teamMap.handoffs.filter((edge) => !hidden.has(edge.to));
  const visibleGroups = TEAM_GROUPS.map((group) => ({
    ...group,
    members: group.members.filter((id) => !hidden.has(id) && actorById[id])
  })).filter((group) => group.members.length);

  return (
    <div className="wf-team-map">
      <div className="wf-george">
        <div className={`wf-actor-card ${actorKindClass(actorById.george.kind)}`}>
          <span className="wf-initials">GB</span>
          <strong>{actorById.george.name}</strong>
          <small>{actorById.george.role}</small>
        </div>
      </div>
      <MotionSafeLines className="wf-spine">
        <MotionSafeLines className="wf-computer-hub">
          <MotionSafeLines className="wf-handoffs-in">
            {handoffs.filter((e) => e.from === 'george').map((edge) => (
              <span key={`${edge.from}-${edge.to}`} className="wf-handoff-label">{edge.label || 'handoff'}</span>
            ))}
          </MotionSafeLines>
          <div className={`wf-actor-card wf-actor-center ${actorKindClass(actorById.computer.kind)}`}>
            <strong>{actorById.computer.name}</strong>
            <small>{actorById.computer.role}</small>
          </div>
        </MotionSafeLines>
      </MotionSafeLines>
      <div className="wf-team-grid">
        {visibleGroups.map((group) => (
          <section className="wf-team-group" key={group.id}>
            <h3>{group.label}</h3>
            <MotionSafeLines className="wf-group-members">
              {group.members.map((memberId) => {
                const actor = actorById[memberId];
                return (
                  <div className={`wf-actor-card ${actorKindClass(actor.kind)}`} key={memberId}>
                    <strong>{actor.name}</strong>
                    <small>{actor.role}</small>
                  </div>
                );
              })}
            </MotionSafeLines>
          </section>
        ))}
      </div>
      <section className="wf-handoff-table">
        <h3>Standing handoffs from Computer</h3>
        <ul>
          {handoffs.filter((edge) => edge.from === 'computer').map((edge) => (
            <li key={`${edge.from}-${edge.to}`}>
              <strong>{actorById[edge.to]?.name || edge.to}</strong>
              {edge.label ? <span>{edge.label}</span> : null}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function StepDetails({ step, workflow }) {
  const actor = actorById[step.actor];
  const gate = step.gate ? gateById[step.gate] : null;
  return (
    <section className="wf-step-detail">
      <div className="wf-step-head">
        <span className={`wf-step-type wf-step-type-${step.type}`}>{step.type}</span>
        <h3>{step.label}</h3>
      </div>
      <dl>
        <div><dt>Actor</dt><dd>{actor?.name || step.actor}</dd></div>
        {step.tools?.length ? (
          <div><dt>Tools</dt><dd>{step.tools.map((id) => toolById[id]?.name || id).join(', ')}</dd></div>
        ) : null}
        {step.receipt ? <div><dt>Receipt</dt><dd>{step.receipt}</dd></div> : null}
        {step.output ? <div><dt>Output</dt><dd>{step.output}</dd></div> : null}
        {gate ? <div><dt>Gate</dt><dd>{gate.label} (approver: {actorById[gate.approver]?.name || gate.approver})</dd></div> : null}
        {workflow.linear?.parentProjectLabel ? (
          <div><dt>Linear</dt><dd>{step.linear?.stepLabel || workflow.linear.parentProjectLabel}</dd></div>
        ) : null}
      </dl>
    </section>
  );
}

function Playback({ workflowId, reducedMotion }) {
  const workflow = flowCatalog.workflows.find((item) => item.id === workflowId);
  const [cursor, setCursor] = useState(() => workflowEntrySteps(workflow)[0] || workflow?.steps[0]?.id);
  const [trail, setTrail] = useState([]);
  const [pendingBranches, setPendingBranches] = useState(null);
  const [pausedOnGate, setPausedOnGate] = useState(false);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const first = workflowEntrySteps(workflow)[0] || workflow?.steps[0]?.id;
    setCursor(first);
    setTrail([]);
    setPendingBranches(null);
    setPausedOnGate(false);
    setPlaying(false);
  }, [workflowId, workflow]);

  const step = workflow?.steps.find((item) => item.id === cursor);
  const branches = useMemo(() => (step ? outgoingEdges(workflow, step.id) : []), [workflow, step]);
  const isGate = step?.type === 'gate';
  const branchChoices = branches.length > 1;

  useEffect(() => {
    if (step?.type === 'gate') setPausedOnGate(true);
  }, [cursor, step?.type]);

  useEffect(() => {
    if (!playing || !step || isGate || branchChoices) {
      if (playing && (isGate || branchChoices)) setPlaying(false);
      return;
    }
    const next = branches[0]?.to;
    if (!next) return;
    const timer = setTimeout(() => {
      setTrail((prev) => [...prev, cursor]);
      setCursor(next);
      setPendingBranches(null);
      setPausedOnGate(false);
    }, reducedMotion ? 2400 : 1400);
    return () => clearTimeout(timer);
  }, [playing, step, cursor, isGate, branchChoices, branches, reducedMotion]);

  function advance(nextId) {
    if (!nextId) return;
    setTrail((prev) => [...prev, cursor]);
    setCursor(nextId);
    setPendingBranches(null);
    setPausedOnGate(false);
  }

  function stepForward() {
    if (!step) return;
    if (isGate && pausedOnGate) {
      const next = branches[0];
      if (next) advance(next.to);
      return;
    }
    if (branchChoices) return;
    if (branches.length === 1) advance(branches[0].to);
    else if (branches.length > 1) setPendingBranches(branches);
  }

  function stepBack() {
    const prev = trail.at(-1);
    if (!prev) return;
    setTrail((items) => items.slice(0, -1));
    setCursor(prev);
    setPendingBranches(null);
    setPausedOnGate(step?.type === 'gate');
    setPlaying(false);
  }

  if (!workflow || !step) return null;

  return (
    <div className="wf-playback">
      <header className="wf-playback-meta">
        <div>
          <span className="eyebrow">PLAYBACK</span>
          <h2>{workflow.title}</h2>
          <p>Trigger: {triggerById[workflow.trigger]?.label || workflow.trigger}</p>
        </div>
        <div className="wf-playback-controls">
          <button type="button" className="icon-button" onClick={stepBack} disabled={!trail.length} aria-label="Previous step"><ChevronLeft size={18} /></button>
          <button type="button" className="icon-button" onClick={() => setPlaying((v) => !v)} aria-label={playing ? 'Pause' : 'Play'}>
            {playing ? <Pause size={18} /> : <Play size={18} />}
          </button>
          <button type="button" className="icon-button" onClick={stepForward} disabled={branchChoices && !pausedOnGate} aria-label="Next step"><ChevronRight size={18} /></button>
        </div>
      </header>

      {isGate ? (
        <div className="wf-gate-bar" role="status">
          <span className="wf-gate-diamond" aria-hidden />
          <div>
            <strong>Gate: {gateById[step.gate]?.label || step.gate}</strong>
            <p>{pausedOnGate ? 'Playback paused at the approval point. Step forward when ready.' : step.label}</p>
          </div>
        </div>
      ) : null}

      {branchChoices || pendingBranches ? (
        <MotionSafeLines className="wf-branch-picker">
          <p>Choose which branch to follow:</p>
          {(pendingBranches || branches).map((edge) => (
            <button key={`${edge.from}-${edge.when}-${edge.to}`} type="button" className="secondary" onClick={() => advance(edge.to)}>
              {edge.when || edge.kind} → {workflow.steps.find((s) => s.id === edge.to)?.label || edge.to}
            </button>
          ))}
        </MotionSafeLines>
      ) : null}

      <StepDetails step={step} workflow={workflow} />

      <ol className="wf-step-list">
        {workflow.steps.map((item) => {
          const active = item.id === cursor;
          const completed = trail.includes(item.id);
          return (
            <li key={item.id} className={active ? 'active' : completed ? 'done' : ''}>
              <button type="button" onClick={() => { setCursor(item.id); setPlaying(false); }}>
                <span>{item.id}</span>
                <strong>{item.label}</strong>
                <small>{actorById[item.actor]?.name || item.actor}</small>
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export default function WorkflowsView() {
  const [mode, setMode] = useState('visualizer');
  const [hidePeripheral, setHidePeripheral] = useState(true);
  const [workflowId, setWorkflowId] = useState(flowCatalog.workflows[0].id);
  const reducedMotion = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  return (
    <div className="wf-view">
      <div className="wf-mode-toggle">
        <button type="button" className={mode === 'visualizer' ? 'active' : ''} onClick={() => setMode('visualizer')}><GitBranch size={16} /> Visualizer</button>
        <button type="button" className={mode === 'map' ? 'active' : ''} onClick={() => setMode('map')}><Network size={16} /> Team map</button>
        <button type="button" className={mode === 'playback' ? 'active' : ''} onClick={() => setMode('playback')}>Playback</button>
      </div>

      {mode === 'visualizer' ? (
        <WorkflowVisualizer workflowId={workflowId} onWorkflowChange={setWorkflowId} />
      ) : mode === 'map' ? (
        <>
          <label className="wf-filter">
            <input type="checkbox" checked={hidePeripheral} onChange={(e) => setHidePeripheral(e.target.checked)} />
            Hide client bots and utilities
          </label>
          <TeamMap hidePeripheral={hidePeripheral} />
        </>
      ) : (
        <>
          <div className="wf-workflow-picker">
            {flowCatalog.workflows.map((workflow) => {
              const wfValidation = validation.workflows[workflow.id];
              const flagged = wfValidation.reviewFlags.length > 0;
              return (
                <button
                  type="button"
                  key={workflow.id}
                  className={`wf-workflow-chip ${workflowId === workflow.id ? 'selected' : ''}`}
                  onClick={() => setWorkflowId(workflow.id)}
                >
                  {workflow.title}
                  {flagged ? <span className="warning-chip" title={wfValidation.reviewFlags.join('\n')}><AlertTriangle size={12} /> Review</span> : null}
                  {wfValidation.issues.length ? <span className="warning-chip">Data</span> : null}
                </button>
              );
            })}
          </div>
          {validation.workflows[workflowId]?.reviewFlags.length ? (
            <span className="wf-review-banner">
              <AlertTriangle size={16} />
              {validation.workflows[workflowId].reviewFlags.join(' · ')}
            </span>
          ) : null}
          <Playback workflowId={workflowId} reducedMotion={reducedMotion} />
        </>
      )}
    </div>
  );
}
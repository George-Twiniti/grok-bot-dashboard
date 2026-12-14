import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  CheckSquare,
  ChevronDown,
  Filter,
  Hand,
  Maximize2,
  Minus,
  Plus,
  Undo2
} from 'lucide-react';
import flowCatalog from './flows.json';
import {
  buildVisualizerGraph,
  groupWorkflowsByDepartment,
  initialVisualizerPan,
  initialVisualizerZoom,
  workflowBotCount,
  workflowStepCount
} from './workflowGraph';

// The summary side card overlays the left of the viewport; keep the graph clear of it.
const SIDECARD_RESERVE = 280;

const actorById = Object.fromEntries(flowCatalog.actors.map((actor) => [actor.id, actor]));
const groups = groupWorkflowsByDepartment(flowCatalog.workflows);

function botCountLabel(count) {
  return `${count} Bot${count === 1 ? '' : 's'}`;
}

function Legend() {
  const items = [
    { key: 'bot', label: 'Bot', node: <span className="wf-viz-legend-dot wf-viz-kind-bot" /> },
    { key: 'human', label: 'Stops for you', node: <span className="wf-viz-legend-dot wf-viz-kind-human-gate" /> },
    { key: 'output', label: 'Output', node: <span className="wf-viz-legend-icon"><CheckSquare size={14} /></span> },
    { key: 'when', label: 'Only when', node: <span className="wf-viz-legend-icon"><Filter size={14} /></span> },
    { key: 'asks', label: 'Asks and waits', node: <span className="wf-viz-legend-icon"><Undo2 size={14} /></span> },
    { key: 'tells', label: 'Tells', node: <span className="wf-viz-legend-icon"><ArrowRight size={14} /></span> }
  ];
  return (
    <div className="wf-viz-legend" aria-label="Graph legend">
      {items.map((item) => (
        <span key={item.key} className="wf-viz-legend-item">
          {item.node}
          {item.label}
        </span>
      ))}
    </div>
  );
}

function WorkflowPicker({ workflowId, onChange }) {
  const [open, setOpen] = useState(false);
  const workflow = flowCatalog.workflows.find((w) => w.id === workflowId);
  const selectedLabel = workflow?.title || workflowId;

  return (
    <div className="wf-viz-picker-wrap">
      <button
        type="button"
        className="wf-viz-picker-trigger"
        aria-expanded={open}
        aria-haspopup="listbox"
        onClick={() => setOpen((v) => !v)}
      >
        <span>{selectedLabel}</span>
        <ChevronDown size={16} aria-hidden />
      </button>
      {open ? (
        <div className="wf-viz-picker-menu" role="listbox">
          <button type="button" className="wf-viz-picker-add" disabled>
            + Add a workflow
          </button>
          {groups.map((group) => (
            <div key={group.department} className="wf-viz-picker-group">
              <div className="wf-viz-picker-heading">{group.department}</div>
              {group.workflows.map((wf) => {
                const bots = workflowBotCount(wf, actorById);
                return (
                  <button
                    type="button"
                    key={wf.id}
                    role="option"
                    aria-selected={wf.id === workflowId}
                    className={`wf-viz-picker-row ${wf.id === workflowId ? 'selected' : ''}`}
                    onClick={() => {
                      onChange(wf.id);
                      setOpen(false);
                    }}
                  >
                    <span className="wf-viz-picker-title">
                      {wf.owner ? <span className="wf-viz-picker-owner">{wf.owner} — </span> : null}
                      {wf.title}
                    </span>
                    <span className="wf-viz-picker-bots">{botCountLabel(bots)}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function GraphNode({ node }) {
  const kindClass = `wf-viz-node wf-viz-kind-${node.kind}`;
  const icon =
    node.kind === 'human-gate' ? (
      <Hand size={18} aria-hidden />
    ) : node.kind === 'end' ? (
      <CheckSquare size={18} aria-hidden />
    ) : node.kind === 'trigger' ? null : (
      <span className="wf-viz-bot-initials" aria-hidden>
        {(node.title || '?').slice(0, 2).toUpperCase()}
      </span>
    );
  return (
    <div
      className={kindClass}
      style={{ left: node.x, top: node.y }}
      data-testid={`viz-node-${node.id}`}
      data-kind={node.kind}
    >
      {icon}
      <strong>{node.title}</strong>
      {node.caption ? <small>{node.caption}</small> : null}
    </div>
  );
}

function edgePath(from, to, curved) {
  const fx = from.x + 56;
  const fy = from.y + 36;
  const tx = to.x + 8;
  const ty = to.y + 36;
  if (!curved) return `M ${fx} ${fy} L ${tx} ${ty}`;
  const mx = (fx + tx) / 2;
  return `M ${fx} ${fy} C ${mx} ${fy}, ${mx} ${ty}, ${tx} ${ty}`;
}

function GraphCanvas({ graph }) {
  const byId = Object.fromEntries(graph.nodes.map((n) => [n.id, n]));
  return (
    <svg className="wf-viz-edges" width={graph.width} height={graph.height} aria-hidden>
      {graph.edges.map((edge) => {
        const from = byId[edge.from];
        const to = byId[edge.to];
        if (!from || !to) return null;
        const midX = (from.x + to.x) / 2 + 40;
        const midY = (from.y + to.y) / 2 + 28;
        return (
          <g key={edge.id} data-testid={`viz-edge-${edge.from}-${edge.to}`}>
            <path
              d={edgePath(from, to, edge.curved)}
              className={edge.dashed ? 'wf-viz-edge wf-viz-edge-dashed' : 'wf-viz-edge'}
              fill="none"
            />
            {edge.label ? (
              <text x={midX} y={midY} className="wf-viz-edge-label">
                {edge.label}
              </text>
            ) : null}
          </g>
        );
      })}
    </svg>
  );
}

export default function WorkflowVisualizer({ workflowId, onWorkflowChange }) {
  const workflow = flowCatalog.workflows.find((w) => w.id === workflowId);
  const graph = useMemo(
    () => (workflow ? buildVisualizerGraph(workflow, flowCatalog) : null),
    [workflow]
  );
  const [scale, setScale] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const dragRef = useRef(null);
  const viewportRef = useRef(null);

  useEffect(() => {
    if (!graph) return;
    const el = viewportRef.current;
    if (!el) return;
    const pad = 24;
    const contentWidth = el.clientWidth - SIDECARD_RESERVE - pad * 2;
    const scale = initialVisualizerZoom(graph.width, contentWidth);
    const trigger = graph.nodes.find((node) => node.id === 'trigger');
    const nextPan = trigger
      ? initialVisualizerPan(trigger, scale, SIDECARD_RESERVE, pad)
      : { x: SIDECARD_RESERVE + pad, y: pad };
    setScale(scale);
    setPan(nextPan);
  }, [workflowId, graph]);

  if (!workflow || !graph) return null;

  const bots = workflowBotCount(workflow, actorById);
  const steps = workflowStepCount(workflow);
  const transform = `translate(${pan.x}px, ${pan.y}px) scale(${scale})`;

  function onPointerDown(event) {
    if (event.button !== 0) return;
    dragRef.current = { x: event.clientX - pan.x, y: event.clientY - pan.y };
    viewportRef.current?.setPointerCapture(event.pointerId);
  }

  function onPointerMove(event) {
    if (!dragRef.current) return;
    setPan({ x: event.clientX - dragRef.current.x, y: event.clientY - dragRef.current.y });
  }

  function onPointerUp() {
    dragRef.current = null;
  }

  function zoomBy(delta) {
    setScale((s) => Math.min(2, Math.max(0.45, Number((s + delta).toFixed(2)))));
  }

  function fitView() {
    const el = viewportRef.current;
    if (!el) return;
    const pad = 24;
    const left = pad + SIDECARD_RESERVE;
    const vw = el.clientWidth - left - pad;
    const vh = el.clientHeight - pad * 2;
    const fit = Math.min(vw / graph.width, vh / graph.height, 1);
    setScale(fit);
    setPan({ x: left, y: pad });
  }

  return (
    <div className="wf-viz-shell" data-testid="workflow-visualizer">
      <header className="wf-viz-topbar">
        <span className="wf-viz-app-name">Grok Bot Dashboard</span>
        <WorkflowPicker workflowId={workflowId} onChange={onWorkflowChange} />
        <button type="button" className="wf-viz-run" disabled title="Playback uses the graph as designed">
          Run: As written
        </button>
      </header>
      <Legend />
      <div className="wf-viz-stage">
        <aside className="wf-viz-sidecard">
          <h2>{workflow.title}</h2>
          <p className="wf-viz-meta">
            {botCountLabel(bots)} · {steps} steps
          </p>
          <p className="wf-viz-desc">{workflow.description || 'Designed team workflow from the flow catalog.'}</p>
          <button type="button" className="wf-viz-more" disabled>
            View more
          </button>
        </aside>
        <div
          className="wf-viz-viewport"
          ref={viewportRef}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerLeave={onPointerUp}
        >
          <div className="wf-viz-graph-layer" style={{ transform }}>
            <GraphCanvas graph={graph} />
            {graph.nodes.map((node) => (
              <GraphNode key={node.id} node={node} />
            ))}
          </div>
        </div>
        <div className="wf-viz-zoom">
          <button type="button" className="icon-button" aria-label="Zoom in" onClick={() => zoomBy(0.1)}>
            <Plus size={18} />
          </button>
          <button type="button" className="icon-button" aria-label="Zoom out" onClick={() => zoomBy(-0.1)}>
            <Minus size={18} />
          </button>
          <button type="button" className="icon-button" aria-label="Fit to screen" onClick={fitView}>
            <Maximize2 size={18} />
          </button>
        </div>
      </div>
    </div>
  );
}
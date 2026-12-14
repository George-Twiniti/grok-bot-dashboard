import { outgoingEdges, workflowEntrySteps } from './workflowValidation';

/** @typedef {'trigger' | 'bot' | 'human-gate' | 'output' | 'end'} VisualNodeKind */

const LAYER_DX = 176;
const ROW_DY = 108;
const ORIGIN_X = 48;
const ORIGIN_Y = 56;

export const VISUALIZER_NODE_LABEL_PX = 12;
export const VISUALIZER_MIN_ON_SCREEN_LABEL_PX = 12;

/** Smallest scale at which node title text (12px in CSS) stays readable on screen. */
export function minReadableVisualizerZoom(
  nodeLabelPx = VISUALIZER_NODE_LABEL_PX,
  minOnScreenPx = VISUALIZER_MIN_ON_SCREEN_LABEL_PX
) {
  return minOnScreenPx / nodeLabelPx;
}

/** Initial zoom on open: ~1×, never shrink-to-fit wide flows below the readable floor. */
export function initialVisualizerZoom(graphWidth, viewportContentWidth) {
  const readable = minReadableVisualizerZoom();
  if (viewportContentWidth / graphWidth < readable) {
    return readable;
  }
  return 1;
}

export function initialVisualizerPan(trigger, scale, sidecardReserve, pad = 24) {
  return {
    x: sidecardReserve + pad - trigger.x * scale,
    y: pad - trigger.y * scale
  };
}

const DEPARTMENT_ORDER = [
  'Support',
  'Engineering',
  'Operations',
  'Marketing',
  'Sales',
  'Finance'
];

/**
 * @param {import('./flows.json').workflows} workflows
 */
export function groupWorkflowsByDepartment(workflows) {
  /** @type {Map<string, import('./flows.json').workflows>} */
  const groups = new Map();
  for (const workflow of workflows) {
    const dept = workflow.department || 'Other';
    if (!groups.has(dept)) groups.set(dept, []);
    groups.get(dept).push(workflow);
  }
  const ordered = [...groups.keys()].sort((a, b) => {
    const ai = DEPARTMENT_ORDER.indexOf(a);
    const bi = DEPARTMENT_ORDER.indexOf(b);
    const ar = ai === -1 ? DEPARTMENT_ORDER.length : ai;
    const br = bi === -1 ? DEPARTMENT_ORDER.length : bi;
    if (ar !== br) return ar - br;
    return a.localeCompare(b);
  });
  return ordered.map((department) => ({
    department,
    workflows: [...groups.get(department)].sort((a, b) => a.title.localeCompare(b.title))
  }));
}

/**
 * @param {import('./flows.json').workflows[number]} workflow
 * @param {Record<string, { kind: string }>} actorById
 */
export function workflowBotCount(workflow, actorById) {
  const botKinds = new Set(['bot', 'external_agent']);
  const ids = workflow.actors || workflow.steps.map((step) => step.actor);
  let count = 0;
  const seen = new Set();
  for (const id of ids) {
    if (seen.has(id)) continue;
    seen.add(id);
    if (botKinds.has(actorById[id]?.kind)) count += 1;
  }
  return count;
}

/**
 * @param {import('./flows.json').workflows[number]} workflow
 */
export function workflowStepCount(workflow) {
  return workflow.steps.length;
}

/**
 * @param {import('./flows.json').workflows[number]['steps'][number]} step
 * @param {{ kind?: string } | undefined} actor
 * @returns {VisualNodeKind}
 */
export function stepVisualKind(step, actor) {
  if (step.type === 'gate') return 'human-gate';
  if (step.output && (step.type === 'work' || step.type === 'handoff')) return 'output';
  if (actor?.kind === 'human') return 'human-gate';
  return 'bot';
}

/**
 * Depth-first classification: edges that point to a step still on the DFS stack
 * (back edges, i.e. loops) are dropped for layout purposes.
 * @param {import('./flows.json').workflows[number]} workflow
 */
function forwardEdgesOnly(workflow) {
  const out = new Map(workflow.steps.map((step) => [step.id, []]));
  workflow.edges.forEach((edge, index) => {
    if (out.has(edge.from) && out.has(edge.to)) out.get(edge.from).push({ edge, index });
  });
  const state = new Map(); // 1 = on stack, 2 = done
  const back = new Set();
  const visit = (id) => {
    state.set(id, 1);
    for (const { edge, index } of out.get(id) || []) {
      const st = state.get(edge.to);
      if (st === 1) back.add(index);
      else if (!st) visit(edge.to);
    }
    state.set(id, 2);
  };
  for (const id of workflowEntrySteps(workflow)) if (!state.get(id)) visit(id);
  for (const step of workflow.steps) if (!state.get(step.id)) visit(step.id);
  return workflow.edges.filter((_, index) => !back.has(index));
}

/**
 * @param {import('./flows.json').workflows[number]} workflow
 * @param {{ actors: { id: string, kind: string, name: string }[], triggers: { id: string, label: string }[] }} catalog
 */
export function buildVisualizerGraph(workflow, catalog) {
  const actorById = Object.fromEntries(catalog.actors.map((a) => [a.id, a]));
  const trigger = catalog.triggers.find((t) => t.id === workflow.trigger);
  const triggerLabel = trigger?.label || workflow.trigger;

  /** @type {Map<string, number>} */
  const layer = new Map();
  layer.set('trigger', 0);

  for (const step of workflow.steps) {
    layer.set(step.id, 0);
  }

  // Send-back / retry edges form cycles; layer only along the forward edges so
  // loop targets do not get pushed to the far right. Back edges are still drawn.
  const forwardEdges = forwardEdgesOnly(workflow);

  const maxRelax = workflow.steps.length + 4;
  for (let round = 0; round < maxRelax; round += 1) {
    let changed = false;
    for (const edge of forwardEdges) {
      const fromLayer = layer.get(edge.from) ?? 0;
      const next = fromLayer + 1;
      if (next > (layer.get(edge.to) ?? 0)) {
        layer.set(edge.to, next);
        changed = true;
      }
    }
    for (const entry of workflowEntrySteps(workflow)) {
      if (1 > (layer.get(entry) ?? 0)) {
        layer.set(entry, 1);
        changed = true;
      }
    }
    if (!changed) break;
  }

  const maxStepLayer = Math.max(0, ...workflow.steps.map((s) => layer.get(s.id) ?? 0));
  const endLayer = maxStepLayer + 1;
  layer.set('__end__', endLayer);

  /** @type {Map<number, string[]>} */
  const byLayer = new Map();
  byLayer.set(0, ['trigger']);
  for (const step of workflow.steps) {
    const l = layer.get(step.id) ?? 1;
    if (!byLayer.has(l)) byLayer.set(l, []);
    byLayer.get(l).push(step.id);
  }
  byLayer.set(endLayer, ['__end__']);

  /** @type {{ id: string, kind: VisualNodeKind, title: string, caption: string, x: number, y: number }[]} */
  const nodes = [];
  const layers = [...byLayer.keys()].sort((a, b) => a - b);
  for (const l of layers) {
    const ids = byLayer.get(l);
    ids.sort();
    ids.forEach((id, row) => {
      const y = ORIGIN_Y + row * ROW_DY;
      const x = ORIGIN_X + l * LAYER_DX;
      if (id === 'trigger') {
        nodes.push({
          id: 'trigger',
          kind: 'trigger',
          title: triggerLabel,
          caption: '',
          x,
          y
        });
        return;
      }
      if (id === '__end__') {
        const last = workflow.steps.find(
          (step) => outgoingEdges(workflow, step.id).length === 0
        );
        nodes.push({
          id: '__end__',
          kind: 'end',
          title: 'Complete',
          caption: last?.label || 'Workflow finished',
          x,
          y
        });
        return;
      }
      const step = workflow.steps.find((s) => s.id === id);
      if (!step) return;
      const actor = actorById[step.actor];
      const kind = stepVisualKind(step, actor);
      nodes.push({
        id: step.id,
        kind,
        title: actor?.name || step.actor,
        caption: step.label,
        x,
        y
      });
    });
  }

  /** @type {{ id: string, from: string, to: string, label: string, dashed: boolean, curved: boolean }[]} */
  const edges = [];
  let edgeSeq = 0;
  for (const entry of workflowEntrySteps(workflow)) {
    edges.push({
      id: `e-trigger-${entry}-${edgeSeq++}`,
      from: 'trigger',
      to: entry,
      label: '',
      dashed: false,
      curved: false
    });
  }
  for (const edge of workflow.edges) {
    const label = edge.when || (edge.kind !== 'next' ? edge.kind : '');
    edges.push({
      id: `e-${edge.from}-${edge.to}-${edgeSeq++}`,
      from: edge.from,
      to: edge.to,
      label: label || '',
      dashed: edge.kind === 'branch' || edge.kind === 'escalation',
      curved: edge.kind === 'handoff' || edge.kind === 'gate'
    });
  }
  for (const step of workflow.steps) {
    if (outgoingEdges(workflow, step.id).length === 0) {
      edges.push({
        id: `e-${step.id}-end-${edgeSeq++}`,
        from: step.id,
        to: '__end__',
        label: '',
        dashed: false,
        curved: false
      });
    }
  }

  return { nodes, edges, width: ORIGIN_X + (endLayer + 1) * LAYER_DX + 80, height: ORIGIN_Y + Math.max(1, ...[...byLayer.values()].map((v) => v.length)) * ROW_DY + 80 };
}

export { DEPARTMENT_ORDER, LAYER_DX, ROW_DY };
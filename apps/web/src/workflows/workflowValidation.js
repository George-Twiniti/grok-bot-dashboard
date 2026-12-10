const REVIEW_ACTIONS = new Set(['send', 'publish', 'merge']);

/** @typedef {{ id: string, issues: string[], reviewFlags: string[] }} WorkflowValidation */

/**
 * @param {import('./flows.json')} catalog
 * @returns {{ workflows: Record<string, WorkflowValidation>, ok: boolean }}
 */
export function validateWorkflowCatalog(catalog) {
  const actorIds = new Set(catalog.actors.map((actor) => actor.id));
  const gateIds = new Set(catalog.gates.map((gate) => gate.id));
  const triggerIds = new Set(catalog.triggers.map((trigger) => trigger.id));
  /** @type {Record<string, WorkflowValidation>} */
  const workflows = {};

  for (const workflow of catalog.workflows) {
    const stepIds = new Set(workflow.steps.map((step) => step.id));
    const stepById = Object.fromEntries(workflow.steps.map((step) => [step.id, step]));
    const issues = [];
    const reviewFlags = [];

    if (!triggerIds.has(workflow.trigger)) {
      issues.push(`unknown trigger: ${workflow.trigger}`);
    }

    for (const step of workflow.steps) {
      if (!actorIds.has(step.actor)) {
        issues.push(`step ${step.id} unknown actor: ${step.actor}`);
      }
      if (step.type === 'gate') {
        if (!step.gate) {
          issues.push(`step ${step.id} gate step missing gate id`);
        } else if (!gateIds.has(step.gate)) {
          issues.push(`step ${step.id} unknown gate: ${step.gate}`);
        }
      }
    }

    for (const edge of workflow.edges) {
      if (!stepIds.has(edge.from)) {
        issues.push(`edge from unknown step: ${edge.from}`);
      }
      if (!stepIds.has(edge.to)) {
        issues.push(`edge to unknown step: ${edge.to}`);
      }
    }

    const predecessors = buildPredecessorMap(workflow);
    const entrySteps = new Set(workflowEntrySteps(workflow));
    for (const step of workflow.steps) {
      if (!requiresReviewFlag(step)) continue;
      const needsFlag = entrySteps.has(step.id) || lacksGateOnSomePath(step.id, stepById, predecessors, entrySteps);
      if (needsFlag) {
        reviewFlags.push(`step ${step.id} (${step.label}) has no gate before send, publish, or merge`);
      }
    }

    workflows[workflow.id] = { id: workflow.id, issues, reviewFlags };
  }

  const ok = Object.values(workflows).every((item) => item.issues.length === 0);
  return { workflows, ok };
}

function requiresReviewFlag(step) {
  if (step.type === 'gate') return false;
  return typeof step.action === 'string' && REVIEW_ACTIONS.has(step.action);
}

/**
 * True when some path from a workflow entry to this step never crosses a gate.
 * @param {string} stepId
 * @param {Record<string, { id: string, type: string }>} stepById
 * @param {Map<string, Set<string>>} predecessors
 * @param {Set<string>} entrySteps
 */
function lacksGateOnSomePath(targetId, stepById, predecessors, entrySteps) {
  const seen = new Set();
  /** @type {{ id: string, seenGate: boolean }[]} */
  const stack = [{ id: targetId, seenGate: false }];
  while (stack.length) {
    const { id, seenGate } = stack.pop();
    const key = `${id}|${seenGate}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (entrySteps.has(id) && id !== targetId && !seenGate) return true;
    for (const pred of predecessors.get(id) || []) {
      const gateBetween = id === targetId ? false : seenGate || stepById[id]?.type === 'gate';
      stack.push({ id: pred, seenGate: gateBetween });
    }
  }
  return false;
}

/** @param {import('./flows.json').workflows[number]} workflow */
function buildPredecessorMap(workflow) {
  /** @type {Map<string, Set<string>>} */
  const map = new Map();
  for (const step of workflow.steps) map.set(step.id, new Set());
  for (const edge of workflow.edges) {
    if (!map.has(edge.to)) map.set(edge.to, new Set());
    map.get(edge.to).add(edge.from);
  }
  return map;
}

/** @param {import('./flows.json').workflows[number]} workflow */
export function workflowEntrySteps(workflow) {
  const incoming = new Map(workflow.steps.map((step) => [step.id, 0]));
  for (const edge of workflow.edges) incoming.set(edge.to, (incoming.get(edge.to) || 0) + 1);
  return workflow.steps.filter((step) => (incoming.get(step.id) || 0) === 0).map((step) => step.id);
}

/** @param {import('./flows.json').workflows[number]} workflow @param {string} stepId */
export function outgoingEdges(workflow, stepId) {
  return workflow.edges.filter((edge) => edge.from === stepId);
}
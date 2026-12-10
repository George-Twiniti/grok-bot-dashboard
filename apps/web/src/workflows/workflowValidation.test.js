import { describe, expect, it } from 'vitest';
import flowCatalog from './flows.json';
import { validateWorkflowCatalog } from './workflowValidation';

describe('validateWorkflowCatalog', () => {
  it('accepts the committed flow catalog', () => {
    const result = validateWorkflowCatalog(flowCatalog);
    expect(result.ok).toBe(true);
    expect(result.workflows['twiniti-web-change'].issues).toEqual([]);
    expect(result.workflows['twiniti-web-change'].reviewFlags).toEqual([]);
    expect(result.workflows['weekly-ai-landscape'].issues).toEqual([]);
    expect(result.workflows['backlink-outreach'].issues).toEqual([]);
    expect(result.workflows['support-ticket'].issues).toEqual([]);
    expect(result.workflows['support-ticket'].reviewFlags).toEqual([
      'step s5 (Send the locked reply, log the send) has no gate before send, publish, or merge'
    ]);
  });

  it('does not flag a check step whose label contains pre-merge', () => {
    const catalog = structuredClone(flowCatalog);
    catalog.workflows[0].steps.find((step) => step.id === 's4').label = 'Pre-merge review';
    const result = validateWorkflowCatalog(catalog);
    expect(result.workflows['twiniti-web-change'].reviewFlags).toEqual([]);
  });

  it('flags an unknown actor on a step', () => {
    const catalog = structuredClone(flowCatalog);
    catalog.workflows[0].steps[0].actor = 'missing-bot';
    const result = validateWorkflowCatalog(catalog);
    expect(result.workflows['twiniti-web-change'].issues).toEqual([
      'step s1 unknown actor: missing-bot'
    ]);
  });

  it('flags an edge to an unknown step', () => {
    const catalog = structuredClone(flowCatalog);
    catalog.workflows[0].edges.push({ from: 's1', to: 'missing-step', kind: 'next' });
    const result = validateWorkflowCatalog(catalog);
    expect(result.workflows['twiniti-web-change'].issues).toEqual([
      'edge to unknown step: missing-step'
    ]);
  });

  it('flags a gate step with an unknown gate id', () => {
    const catalog = structuredClone(flowCatalog);
    catalog.workflows[0].steps.find((step) => step.id === 'g1').gate = 'spend';
    const result = validateWorkflowCatalog(catalog);
    expect(result.workflows['twiniti-web-change'].issues).toEqual([
      'step g1 unknown gate: spend'
    ]);
  });

  it('flags an unknown workflow trigger', () => {
    const catalog = structuredClone(flowCatalog);
    catalog.workflows[0].trigger = 'cron-unknown';
    const result = validateWorkflowCatalog(catalog);
    expect(result.workflows['twiniti-web-change'].issues).toEqual([
      'unknown trigger: cron-unknown'
    ]);
  });

  it('flags action send when no gate lies on every path to the step', () => {
    const catalog = structuredClone(flowCatalog);
    const workflow = {
      id: 'unsafe-send',
      title: 'Unsafe send',
      scope: 'internal',
      trigger: 'george-request',
      actors: ['computer'],
      steps: [
        { id: 's1', actor: 'computer', type: 'work', label: 'Send the newsletter', action: 'send' },
        { id: 'g1', actor: 'george', type: 'gate', gate: 'publish', label: 'Approve publish' }
      ],
      edges: [
        { from: 's1', to: 'g1', kind: 'next' }
      ]
    };
    catalog.workflows.push(workflow);
    const result = validateWorkflowCatalog(catalog);
    expect(result.workflows['unsafe-send'].reviewFlags).toEqual([
      'step s1 (Send the newsletter) has no gate before send, publish, or merge'
    ]);
  });

  it('flags action merge when no gate lies on the path', () => {
    const catalog = structuredClone(flowCatalog);
    catalog.workflows.push({
      id: 'unsafe-merge',
      title: 'Unsafe merge',
      scope: 'internal',
      trigger: 'george-request',
      actors: ['harry'],
      steps: [
        { id: 's1', actor: 'harry', type: 'work', label: 'Merge to main', action: 'merge' }
      ],
      edges: []
    });
    const result = validateWorkflowCatalog(catalog);
    expect(result.workflows['unsafe-merge'].reviewFlags).toEqual([
      'step s1 (Merge to main) has no gate before send, publish, or merge'
    ]);
  });

  it('does not flag action merge when a gate is required on the path first', () => {
    const catalog = structuredClone(flowCatalog);
    catalog.workflows.push({
      id: 'gated-merge',
      title: 'Gated merge',
      scope: 'internal',
      trigger: 'george-request',
      actors: ['computer', 'george', 'harry'],
      steps: [
        { id: 's1', actor: 'computer', type: 'work', label: 'Prep release' },
        { id: 'g1', actor: 'george', type: 'gate', gate: 'merge', label: 'Approve merge' },
        { id: 's2', actor: 'harry', type: 'work', label: 'Merge to main', action: 'merge' }
      ],
      edges: [
        { from: 's1', to: 'g1', kind: 'next' },
        { from: 'g1', to: 's2', kind: 'next' }
      ]
    });
    const result = validateWorkflowCatalog(catalog);
    expect(result.workflows['gated-merge'].reviewFlags).toEqual([]);
  });
});
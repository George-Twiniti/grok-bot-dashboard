import { describe, expect, it } from 'vitest';
import flowCatalog from './flows.json';
import {
  buildVisualizerGraph,
  groupWorkflowsByDepartment,
  initialVisualizerPan,
  initialVisualizerZoom,
  minReadableVisualizerZoom,
  workflowBotCount
} from './workflowGraph';

const actorById = Object.fromEntries(flowCatalog.actors.map((actor) => [actor.id, actor]));

describe('groupWorkflowsByDepartment', () => {
  it('groups catalog workflows by department with bot counts', () => {
    const groups = groupWorkflowsByDepartment(flowCatalog.workflows);
    expect(groups.map((g) => g.department)).toEqual([
      'Support',
      'Engineering',
      'Marketing'
    ]);
    const support = groups.find((g) => g.department === 'Support');
    expect(support.workflows.map((w) => w.id)).toEqual(['support-ticket']);
    expect(workflowBotCount(support.workflows[0], actorById)).toBe(3);

    const engineering = groups.find((g) => g.department === 'Engineering');
    expect(engineering.workflows[0].id).toBe('twiniti-web-change');
    expect(workflowBotCount(engineering.workflows[0], actorById)).toBe(5);

    const marketing = groups.find((g) => g.department === 'Marketing');
    expect(marketing.workflows.map((w) => w.id)).toEqual(['backlink-outreach', 'weekly-ai-landscape']);
    expect(workflowBotCount(marketing.workflows[0], actorById)).toBe(3);
    expect(workflowBotCount(marketing.workflows[1], actorById)).toBe(4);
  });
});

describe('buildVisualizerGraph', () => {
  it('renders support ticket trigger, steps, gates, branches, and end', () => {
    const workflow = flowCatalog.workflows.find((w) => w.id === 'support-ticket');
    const graph = buildVisualizerGraph(workflow, flowCatalog);
    const nodeIds = graph.nodes.map((n) => n.id);
    expect(nodeIds).toContain('trigger');
    expect(nodeIds).toContain('s1');
    expect(nodeIds).toContain('g1');
    expect(nodeIds).toContain('__end__');
    const gate = graph.nodes.find((n) => n.id === 'g1');
    expect(gate?.kind).toBe('human-gate');
    const edges = graph.edges.map((e) => `${e.from}->${e.to}:${e.label}`);
    expect(edges).toContain('trigger->s1:');
    expect(edges).toContain('s3->s5:quality yes');
    expect(edges).toContain('s3->s4:needs decision');
    expect(edges).toContain('g1->s5:approved');
    expect(edges.some((e) => e.startsWith('s5->__end__'))).toBe(true);
  });

  it('renders engineering workflow with review branch labels', () => {
    const workflow = flowCatalog.workflows.find((w) => w.id === 'twiniti-web-change');
    const graph = buildVisualizerGraph(workflow, flowCatalog);
    const labels = graph.edges.map((e) => e.label).filter(Boolean);
    expect(labels).toContain('PASS');
    expect(labels).toContain('CONCERNS');
    expect(graph.nodes.filter((n) => n.kind === 'human-gate').length).toBeGreaterThanOrEqual(2);
  });

  it('opens wide flows at readable zoom instead of shrink-to-fit', () => {
    const readable = minReadableVisualizerZoom();
    for (const id of ['twiniti-web-change', 'support-ticket', 'weekly-ai-landscape']) {
      const workflow = flowCatalog.workflows.find((w) => w.id === id);
      const graph = buildVisualizerGraph(workflow, flowCatalog);
      const viewportContentWidth = 640;
      const shrinkToFit = viewportContentWidth / graph.width;
      const zoom = initialVisualizerZoom(graph.width, viewportContentWidth);
      if (graph.width > viewportContentWidth) {
        expect(shrinkToFit).toBeLessThan(readable);
      }
      expect(zoom).toBeGreaterThanOrEqual(readable);
    }
    const engineering = flowCatalog.workflows.find((w) => w.id === 'twiniti-web-change');
    const graph = buildVisualizerGraph(engineering, flowCatalog);
    const trigger = graph.nodes.find((n) => n.id === 'trigger');
    const scale = initialVisualizerZoom(graph.width, 640);
    const pan = initialVisualizerPan(trigger, scale, 280, 24);
    expect(pan.x + trigger.x * scale).toBe(304);
    expect(pan.y + trigger.y * scale).toBe(24);
  });

  it('keeps cyclic workflows compact by ignoring back edges for layout', () => {
    for (const id of ['twiniti-web-change', 'weekly-ai-landscape']) {
      const workflow = flowCatalog.workflows.find((w) => w.id === id);
      const graph = buildVisualizerGraph(workflow, flowCatalog);
      // trigger + steps laid out left to right: width stays proportional to step count
      expect(graph.width).toBeLessThan(176 * (workflow.steps.length + 3) + 200);
      const trigger = graph.nodes.find((n) => n.id === 'trigger');
      for (const node of graph.nodes) {
        if (node.id !== 'trigger') expect(node.x).toBeGreaterThan(trigger.x);
      }
    }
    const engineering = flowCatalog.workflows.find((w) => w.id === 'twiniti-web-change');
    const graph = buildVisualizerGraph(engineering, flowCatalog);
    // loop edges are still drawn
    expect(graph.edges.some((e) => e.from === 's4' && e.to === 's2')).toBe(true);
  });
});

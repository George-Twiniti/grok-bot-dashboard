import { z } from 'zod';

export const eventSchema = z.object({
  schema_version: z.string().min(1),
  event_id: z.string().min(3),
  event_type: z.string().regex(/^(task|step|tool|artifact|validation|usage)\./),
  occurred_at: z.string().datetime(),
  sequence: z.number().int().nonnegative(),
  workspace_id: z.string().min(2),
  task_id: z.string().min(3),
  correlation_id: z.string().optional(),
  causation_id: z.string().optional(),
  source: z.object({
    agent_id: z.string().min(1),
    agent_version: z.string().optional(),
    environment: z.string().optional(),
    session_id: z.string().optional(),
    session_url: z.string().url().optional()
  }),
  task: z.object({
    routine_key: z.string().min(1),
    routine_version: z.string().optional(),
    title: z.string().min(1),
    parent_task_id: z.string().nullable().optional(),
    tags: z.array(z.string()).default([])
  }).optional(),
  data: z.object({
    status: z.string().optional(),
    summary: z.string().optional(),
    outcome: z.string().optional(),
    progress: z.object({
      current: z.number(),
      total: z.number(),
      unit: z.string().optional()
    }).optional(),
    metrics: z.record(z.string(), z.number()).optional(),
    custom: z.record(z.string(), z.unknown()).optional()
  }).passthrough()
}).superRefine((event, ctx) => {
  if (!event.event_type.startsWith('usage.') && !event.task) {
    ctx.addIssue({ code: 'custom', path: ['task'], message: 'Task metadata is required for non-usage events' });
  }
});

export const statusByEvent = {
  'task.queued': 'queued',
  'task.started': 'running',
  'task.waiting_for_external': 'waiting_for_external',
  'task.waiting_for_human': 'waiting_for_human',
  'task.blocked': 'blocked',
  'task.completed': 'completed',
  'task.failed': 'failed',
  'task.cancelled': 'cancelled'
};


import dotenv from 'dotenv';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const DEV_WEBHOOK_SECRET = 'local-development-secret-change-me';
const apiRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export function loadConfig(overrides = {}) {
  dotenv.config({ path: resolve(apiRoot, '.env'), override: false, quiet: true });
  const config = {
    nodeEnv: process.env.NODE_ENV || 'development',
    port: Number(process.env.PORT || 4100),
    databasePath: process.env.DATABASE_PATH || './data/observatory.db',
    webhookKeyId: process.env.WEBHOOK_KEY_ID || 'whk_local',
    webhookSecret: process.env.WEBHOOK_SECRET || DEV_WEBHOOK_SECRET,
    webhookToleranceSeconds: Number(process.env.WEBHOOK_TOLERANCE_SECONDS || 300),
    agentQuietHours: Number(process.env.AGENT_QUIET_HOURS || 12),
    taskStallHours: Number(process.env.TASK_STALL_HOURS || 72),
    linearApiKey: process.env.LINEAR_API_KEY || '',
    linearNeedsGeorgeLabel: process.env.LINEAR_NEEDS_GEORGE_LABEL || 'Needs-George',
    githubToken: process.env.GITHUB_TOKEN || '',
    githubOrg: process.env.GITHUB_ORG || 'Twiniti-Hub',
    githubReviewLogin: process.env.GITHUB_REVIEW_LOGIN || 'George-Twiniti',
    dashboardPassword: process.env.DASHBOARD_PASSWORD || '',
    webDistPath: process.env.WEB_DIST_PATH || '',
    ...overrides
  };
  validateConfig(config);
  return config;
}

export function validateConfig(config) {
  if (config.nodeEnv !== 'development' && config.webhookSecret === DEV_WEBHOOK_SECRET) {
    throw new Error('Refusing to start outside development with the default webhook secret. Set WEBHOOK_SECRET in apps/api/.env.');
  }
  if (!config.webhookSecret || config.webhookSecret.length < 16) throw new Error('WEBHOOK_SECRET must be at least 16 characters.');
  return config;
}


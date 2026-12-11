import crypto from 'node:crypto';

export const WEBHOOK_PATH = '/api/v1/webhooks/agent-events';
const OPEN_PATHS = new Set(['/api/health']);

function digest(value) {
  return crypto.createHash('sha256').update(value).digest();
}

// Shared-password gate (HTTP Basic). The username is ignored; only the password is checked.
export function createAccessGate({ password, nodeEnv }) {
  if (!password && nodeEnv === 'production') {
    throw new Error('DASHBOARD_PASSWORD must be set in production.');
  }
  if (password && password.length < 12) throw new Error('DASHBOARD_PASSWORD must be at least 12 characters.');
  const expected = password ? digest(password) : null;

  return function accessGate(req, res, next) {
    if (!expected) return next();
    if (req.method === 'POST' && req.path === WEBHOOK_PATH) return next();
    if (req.method === 'GET' && OPEN_PATHS.has(req.path)) return next();
    const header = req.header('authorization') || '';
    if (header.startsWith('Basic ')) {
      const decoded = Buffer.from(header.slice(6), 'base64').toString('utf8');
      const supplied = decoded.slice(decoded.indexOf(':') + 1);
      if (decoded.includes(':') && crypto.timingSafeEqual(digest(supplied), expected)) return next();
    }
    res.set('WWW-Authenticate', 'Basic realm="Grok Bot Dashboard", charset="UTF-8"');
    res.set('Cache-Control', 'no-store');
    return res.status(401).json({ error: 'Authentication required' });
  };
}
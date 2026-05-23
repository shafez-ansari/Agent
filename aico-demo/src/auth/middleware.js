import { verifyAccessToken } from './tokens.js';

export async function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const match = header.match(/^Bearer\s+(.+)$/i);
  if (!match) return res.status(401).json({ error: 'missing bearer token' });
  try {
    req.user = await verifyAccessToken(match[1]);
    next();
  } catch (e) {
    res.status(401).json({ error: 'invalid token', detail: e.code || e.message });
  }
}

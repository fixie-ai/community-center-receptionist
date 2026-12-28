import { createHash, timingSafeEqual } from 'node:crypto';
import 'dotenv/config';

const TOOLS_SECRET = process.env.TOOLS_SECRET ?? '';

if (TOOLS_SECRET.length < 16) throw new Error('TOOLS_SECRET must have at least 16 characters');

// Hashes have the same length, which timingSafeEqual needs.
function isEqual(a, b) {
  const sha256 = (text) => createHash('sha256').update(text).digest();
  return timingSafeEqual(sha256(a), sha256(b));
}

// Lets in only our agents' tool calls and our own daily job. For tool calls, Ultravox sends the
// secret that toolAuthTokens gives it. The model never sees it.
export function requireToolsSecret(req, res, next) {
  if (!isEqual(req.get('Authorization') ?? '', `Bearer ${TOOLS_SECRET}`)) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  next();
}

// Each tool that calls this server needs both: `requirements` in its definition, and
// `authTokens` next to it.
export const toolRequirements = {
  httpSecurityOptions: {
    options: [{ requirements: { toolsSecret: { httpAuth: { scheme: 'Bearer' } } } }]
  }
};
export const toolAuthTokens = { toolsSecret: TOOLS_SECRET };

import { SignJWT, jwtVerify } from 'jose';
import { getAccessSecret, getRefreshSecret } from './keys.js';

const ACCESS_TTL_SEC = Number(process.env.ACCESS_TTL_SEC || 900);          // 15 min
const REFRESH_TTL_SEC = Number(process.env.REFRESH_TTL_SEC || 60 * 60 * 24 * 14); // 14 days
const ISSUER = 'aico-demo';
const AUDIENCE = 'aico-demo-client';

const revokedJti = new Set();

export async function mintAccessToken({ sub, roles }) {
  const secret = await getAccessSecret();
  const jti = `acc-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  return new SignJWT({ roles })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(sub)
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setJti(jti)
    .setIssuedAt()
    .setExpirationTime(`${ACCESS_TTL_SEC}s`)
    .sign(secret);
}

export async function mintRefreshToken({ sub }) {
  const secret = await getRefreshSecret();
  const jti = `ref-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  return new SignJWT({})
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(sub)
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setJti(jti)
    .setIssuedAt()
    .setExpirationTime(`${REFRESH_TTL_SEC}s`)
    .sign(secret);
}

export async function verifyAccessToken(token) {
  const secret = await getAccessSecret();
  const { payload } = await jwtVerify(token, secret, { issuer: ISSUER, audience: AUDIENCE });
  if (payload.jti && revokedJti.has(payload.jti)) {
    const err = new Error('token revoked'); err.code = 'TOKEN_REVOKED'; throw err;
  }
  return payload;
}

export async function verifyRefreshToken(token) {
  const secret = await getRefreshSecret();
  const { payload } = await jwtVerify(token, secret, { issuer: ISSUER, audience: AUDIENCE });
  if (payload.jti && revokedJti.has(payload.jti)) {
    const err = new Error('token revoked'); err.code = 'TOKEN_REVOKED'; throw err;
  }
  return payload;
}

export function revokeJti(jti) { revokedJti.add(jti); }
export function _resetRevocations() { revokedJti.clear(); }

import jwt from 'jsonwebtoken';
import type { SessionData } from '../types';

const JWT_SECRET = process.env.JWT_SECRET || 'dev-jwt-secret-change-me-min-32-characters';
export const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '8h';

export interface JwtPayload {
  sub: string; // user id
  role: SessionData['role'];
  email: string;
}

/** Sign a JWT bearer token (issued by the custom `login` mutation). */
export function signToken(payload: JwtPayload): string {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN as any });
}

/** Verify a JWT bearer token; returns the payload or null. */
export function verifyToken(token: string): JwtPayload | null {
  try {
    return jwt.verify(token, JWT_SECRET) as JwtPayload;
  } catch {
    return null;
  }
}

import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';

const SESSION_TTL_HOURS = 12;

export function hashPassword(password: string): { hash: string; salt: string } {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash, salt };
}

export function verifyPassword(password: string, hash: string, salt: string): boolean {
  const actual = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(hash, 'hex');
  return expected.length === actual.length && crypto.timingSafeEqual(actual, expected);
}

export function constantTimeEqual(left: string, right: string): boolean {
  const leftHash = crypto.createHash('sha256').update(left).digest();
  const rightHash = crypto.createHash('sha256').update(right).digest();
  return crypto.timingSafeEqual(leftHash, rightHash);
}

export function issueSession(
  db: DatabaseSync,
  userType: 'VENDOR' | 'VENDOR_PENDING' | 'ADMIN',
  subjectId: string,
): string {
  db.prepare('DELETE FROM auth_sessions WHERE expires_at <= ?').run(new Date().toISOString());
  const token = crypto.randomBytes(32).toString('base64url');
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const expiresAt = new Date(Date.now() + SESSION_TTL_HOURS * 60 * 60 * 1000).toISOString();
  db.prepare(
    `INSERT INTO auth_sessions (token_hash, user_type, subject_id, expires_at)
     VALUES (?, ?, ?, ?)`,
  ).run(tokenHash, userType, subjectId, expiresAt);
  return token;
}

export function resolveSession(
  db: DatabaseSync,
  token: string,
  userType: 'VENDOR' | 'VENDOR_PENDING' | 'ADMIN',
): string | undefined {
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const row = db
    .prepare(
      `SELECT subject_id, expires_at FROM auth_sessions
       WHERE token_hash = ? AND user_type = ?`,
    )
    .get(tokenHash, userType) as { subject_id: string; expires_at: string } | undefined;
  if (!row) return undefined;
  if (Date.parse(row.expires_at) <= Date.now()) {
    db.prepare('DELETE FROM auth_sessions WHERE token_hash = ?').run(tokenHash);
    return undefined;
  }
  return row.subject_id;
}

export function revokeSession(db: DatabaseSync, token: string): void {
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  db.prepare('DELETE FROM auth_sessions WHERE token_hash = ?').run(tokenHash);
}

export function issueCustomerSession(db: DatabaseSync, customerId: string): string {
  db.prepare('DELETE FROM customer_sessions WHERE expires_at <= ?').run(new Date().toISOString());
  const token = crypto.randomBytes(32).toString('base64url');
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const expiresAt = new Date(Date.now() + SESSION_TTL_HOURS * 60 * 60 * 1000).toISOString();
  db.prepare(
    'INSERT INTO customer_sessions (token_hash, customer_id, expires_at) VALUES (?, ?, ?)',
  ).run(tokenHash, customerId, expiresAt);
  return token;
}

export function resolveCustomerSession(db: DatabaseSync, token: string): string | undefined {
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const row = db.prepare(
    'SELECT customer_id, expires_at FROM customer_sessions WHERE token_hash = ?',
  ).get(tokenHash) as { customer_id: string; expires_at: string } | undefined;
  if (!row) return undefined;
  if (Date.parse(row.expires_at) <= Date.now()) {
    db.prepare('DELETE FROM customer_sessions WHERE token_hash = ?').run(tokenHash);
    return undefined;
  }
  return row.customer_id;
}

export function revokeCustomerSession(db: DatabaseSync, token: string): void {
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  db.prepare('DELETE FROM customer_sessions WHERE token_hash = ?').run(tokenHash);
}

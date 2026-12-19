import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { ServiceError } from './service.js';

type ContactType = 'email' | 'mobile';

export function isOtpTestMode(): boolean {
  return process.env.SHOPHOP_OTP_TEST_MODE === 'true' && process.env.NODE_ENV !== 'production';
}

function hashCode(code: string): string {
  const secret = process.env.SHOPHOP_OTP_SECRET ??
    (isOtpTestMode() ? 'shophop-non-production-test-otp' : undefined);
  if (!secret) throw new ServiceError(503, 'Customer verification is not configured');
  return crypto.createHmac('sha256', secret).update(code).digest('hex');
}

async function deliverOtp(type: ContactType, contact: string, code: string): Promise<void> {
  if (isOtpTestMode()) return;
  if (type === 'email') {
    const apiKey = process.env.SHOPHOP_EMAIL_API_KEY;
    const from = process.env.SHOPHOP_EMAIL_FROM;
    if (!apiKey || !from) throw new ServiceError(503, 'Email verification is not configured');
    const response = await fetch('https://api.sendgrid.com/v3/mail/send', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        personalizations: [{ to: [{ email: contact }] }],
        from: { email: from },
        subject: 'Your ShopHop verification code',
        content: [{ type: 'text/plain', value: `Your ShopHop verification code is ${code}. It expires in 10 minutes.` }],
      }),
    });
    if (!response.ok) throw new ServiceError(502, 'Unable to send verification email');
    return;
  }

  const accountSid = process.env.SHOPHOP_SMS_ACCOUNT_SID;
  const authToken = process.env.SHOPHOP_SMS_AUTH_TOKEN;
  const from = process.env.SHOPHOP_SMS_FROM;
  if (!accountSid || !authToken || !from) {
    throw new ServiceError(503, 'Mobile verification is not configured');
  }
  const response = await fetch(
    `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(accountSid)}/Messages.json`,
    {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(`${accountSid}:${authToken}`).toString('base64')}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        To: contact,
        From: from,
        Body: `Your ShopHop verification code is ${code}. It expires in 10 minutes.`,
      }),
    },
  );
  if (!response.ok) throw new ServiceError(502, 'Unable to send verification SMS');
}

export async function sendCustomerOtp(
  db: DatabaseSync,
  type: ContactType,
  rawContact: string,
): Promise<void> {
  const contact = type === 'email'
    ? rawContact.trim().toLowerCase()
    : rawContact.trim().replace(/[\s()-]/g, '');
  if (type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact)) {
    throw new ServiceError(400, 'Enter a valid email address');
  }
  if (type === 'mobile' && !/^\+[1-9]\d{7,14}$/.test(contact)) {
    throw new ServiceError(400, 'Enter a mobile number in international format, such as +14155550123');
  }
  const now = new Date();
  const since = new Date(now.getTime() - 10 * 60 * 1000).toISOString();
  const recent = db.prepare(
    `SELECT COUNT(*) AS count FROM customer_otp_requests
     WHERE contact_type = ? AND contact_value = ? AND sent_at > ?`,
  ).get(type, contact, since) as { count: number };
  const last = db.prepare(
    `SELECT sent_at FROM customer_otp_requests
     WHERE contact_type = ? AND contact_value = ? ORDER BY sent_at DESC LIMIT 1`,
  ).get(type, contact) as { sent_at: string } | undefined;
  if (recent.count >= 3) throw new ServiceError(429, 'Too many codes requested. Try again in 10 minutes.');
  if (last && now.getTime() - Date.parse(last.sent_at) < 60_000) {
    throw new ServiceError(429, 'Wait one minute before requesting another code.');
  }

  const code = isOtpTestMode()
    ? '123456'
    : crypto.randomInt(0, 1_000_000).toString().padStart(6, '0');
  const id = crypto.randomUUID();
  const expiresAt = new Date(now.getTime() + 10 * 60 * 1000).toISOString();
  const codeHash = hashCode(code);
  await deliverOtp(type, contact, code);
  db.prepare(
    `INSERT INTO customer_otp_requests
     (id, contact_type, contact_value, code_hash, expires_at, sent_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(id, type, contact, codeHash, expiresAt, now.toISOString());
}

export function verifyCustomerOtp(
  db: DatabaseSync,
  type: ContactType,
  rawContact: string,
  code: string,
): { id: string; email: string | null; phone: string | null; displayName: string } {
  const contact = type === 'email'
    ? rawContact.trim().toLowerCase()
    : rawContact.trim().replace(/[\s()-]/g, '');
  const request = db.prepare(
    `SELECT id, code_hash, expires_at, attempts, verified_at FROM customer_otp_requests
     WHERE contact_type = ? AND contact_value = ?
     ORDER BY sent_at DESC, rowid DESC LIMIT 1`,
  ).get(type, contact) as
    | { id: string; code_hash: string; expires_at: string; attempts: number; verified_at: string | null }
    | undefined;
  if (!request || request.verified_at || Date.parse(request.expires_at) <= Date.now() || request.attempts >= 5 ||
      typeof code !== 'string' || !/^\d{6}$/.test(code)) {
    throw new ServiceError(400, 'Verification code is invalid or expired');
  }
  const actual = Buffer.from(hashCode(code), 'hex');
  const expected = Buffer.from(request.code_hash, 'hex');
  if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) {
    db.prepare('UPDATE customer_otp_requests SET attempts = attempts + 1 WHERE id = ?')
      .run(request.id);
    throw new ServiceError(400, 'Verification code is invalid or expired');
  }
  db.prepare('UPDATE customer_otp_requests SET verified_at = ? WHERE id = ?')
    .run(new Date().toISOString(), request.id);

  const existing = type === 'email'
    ? db.prepare('SELECT id, email, phone, display_name FROM customers WHERE email = ? COLLATE NOCASE').get(contact)
    : db.prepare('SELECT id, email, phone, display_name FROM customers WHERE phone = ?').get(contact);
  const customer = existing as
    | { id: string; email: string | null; phone: string | null; display_name: string }
    | undefined;
  if (customer) {
    return {
      id: customer.id,
      email: customer.email,
      phone: customer.phone,
      displayName: customer.display_name,
    };
  }

  const customerId = `customer_${crypto.randomUUID()}`;
  const timestamp = new Date().toISOString();
  db.prepare(
    `INSERT INTO customers (id, email, phone, display_name, created_at)
     VALUES (?, ?, ?, '', ?)`,
  ).run(customerId, type === 'email' ? contact : null, type === 'mobile' ? contact : null, timestamp);
  return {
    id: customerId,
    email: type === 'email' ? contact : null,
    phone: type === 'mobile' ? contact : null,
    displayName: '',
  };
}

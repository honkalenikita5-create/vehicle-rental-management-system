import crypto from 'node:crypto';
import { Router } from 'express';
import { db, ensureUserReferralCode, mapUserRow, runTransaction } from '../db.ts';
import {
  clearBootstrapToken,
  clearSessionCookie,
  getAdminCount,
  hashPassword,
  setSessionCookie,
  signSessionToken,
  verifyBootstrapToken,
  verifyPassword,
  type AuthenticatedRequest,
} from '../auth.ts';
import {
  normalizeIndianPhone,
  validateEmail,
  validateIndianPhone,
  validatePasswordStrength,
} from '../../src/shared/validation.ts';
import { REFERRAL_REWARD_AMOUNT, normalizeReferralCode } from '../../src/shared/referrals.ts';

export const authRouter = Router();

const resetTokens = new Map<string, { userId: string; expiresAt: number }>();

authRouter.post('/register', (req, res) => {
  const { fullName, email, phone, password, confirmPassword, acceptTerms, referralCode } = req.body as {
    fullName?: string;
    email?: string;
    phone?: string;
    password?: string;
    confirmPassword?: string;
    acceptTerms?: boolean;
    referralCode?: string;
  };

  if (!fullName || fullName.trim().length < 2 || fullName.trim().length > 100) {
    res.status(400).json({ error: 'Full name must be between 2 and 100 characters.' });
    return;
  }
  const emailCheck = validateEmail(email ?? '');
  if (!emailCheck.valid) {
    res.status(400).json({ error: emailCheck.error });
    return;
  }
  const phoneCheck = validateIndianPhone(phone ?? '');
  if (!phoneCheck.valid) {
    res.status(400).json({ error: phoneCheck.error });
    return;
  }
  const passCheck = validatePasswordStrength(password ?? '');
  if (!passCheck.valid) {
    res.status(400).json({ error: passCheck.error });
    return;
  }
  if (password !== confirmPassword) {
    res.status(400).json({ error: 'Password and Confirm Password must match.' });
    return;
  }
  if (!acceptTerms) {
    res.status(400).json({ error: 'You must accept the Terms and Conditions to create an account.' });
    return;
  }

  const normalizedEmail = (email ?? '').trim().toLowerCase();
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(normalizedEmail);
  if (existing) {
    res.status(409).json({ error: 'An account with this email address already exists.' });
    return;
  }

  const cleanedRefInput = referralCode ? normalizeReferralCode(referralCode) : '';
  let referrerRow: { user_id: string; code: string; full_name: string } | undefined;
  if (cleanedRefInput) {
    referrerRow = db
      .prepare(
        `SELECT rc.user_id, rc.code, u.full_name
         FROM user_referral_codes rc
         JOIN users u ON rc.user_id = u.id
         WHERE rc.code = ? AND u.role = 'CUSTOMER' AND u.is_active = 1
         LIMIT 1`,
      )
      .get(cleanedRefInput) as { user_id: string; code: string; full_name: string } | undefined;
    if (!referrerRow) {
      res.status(400).json({
        error: 'Invalid referral code. Please check the code or leave the field blank.',
      });
      return;
    }
  }

  const now = new Date().toISOString();
  const id = `usr-${crypto.randomUUID()}`;
  const cleanName = fullName.trim();
  const normalizedPhone = normalizeIndianPhone(phone ?? '');
  const passwordHash = hashPassword(password ?? '');

  const user = runTransaction(() => {
    // Public registration strictly creates CUSTOMER role only.
    db.prepare(
      'INSERT INTO users (id, full_name, email, phone, password_hash, role, is_active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)',
    ).run(id, cleanName, normalizedEmail, normalizedPhone, passwordHash, 'CUSTOMER', now, now);

    ensureUserReferralCode(id, cleanName);

    db.prepare(
      'INSERT INTO notifications (id, user_id, title, message, type, is_read, related_id, created_at) VALUES (?, ?, ?, ?, ?, 0, ?, ?)',
    ).run(
      `ntf-${crypto.randomUUID()}`,
      id,
      'Welcome to PRUVO',
      'Complete your profile and upload your driving licence for faster vehicle pickup verification.',
      'info',
      null,
      now,
    );

    if (referrerRow && referrerRow.user_id !== id) {
      const referralId = `ref-${crypto.randomUUID()}`;
      db.prepare(
        `INSERT INTO referrals (
          id, referrer_user_id, referred_user_id, referred_name, referral_code,
          status, first_booking_id, reward_amount, reward_status, redeemed_booking_id,
          created_at, completed_at, redeemed_at
        ) VALUES (?, ?, ?, ?, ?, 'Pending', NULL, ?, 'Locked', NULL, ?, NULL, NULL)`,
      ).run(
        referralId,
        referrerRow.user_id,
        id,
        cleanName,
        referrerRow.code,
        REFERRAL_REWARD_AMOUNT,
        now,
      );

      db.prepare(
        'INSERT INTO notifications (id, user_id, title, message, type, is_read, related_id, created_at) VALUES (?, ?, ?, ?, ?, 0, ?, ?)',
      ).run(
        `ntf-${crypto.randomUUID()}`,
        referrerRow.user_id,
        'New Referral Sign-Up',
        `${cleanName} joined PRUVO using your code ${referrerRow.code}. You will unlock ₹${REFERRAL_REWARD_AMOUNT} off your next booking once they complete their first rental.`,
        'info',
        referralId,
        now,
      );
    }

    const userRow = db
      .prepare('SELECT id, full_name, email, phone, role, is_active, created_at, updated_at FROM users WHERE id = ?')
      .get(id) as Record<string, unknown>;
    return mapUserRow(userRow);
  });

  const token = signSessionToken(user.id, user.role);
  setSessionCookie(res, token, req, true);
  res.status(201).json({ user, token });
});

authRouter.post('/login', (req, res) => {
  const { email, password, portal, rememberMe } = req.body as {
    email?: string;
    password?: string;
    portal?: 'CUSTOMER' | 'ADMIN';
    rememberMe?: boolean;
  };

  const emailCheck = validateEmail(email ?? '');
  if (!emailCheck.valid) {
    res.status(400).json({ error: emailCheck.error });
    return;
  }
  if (!password) {
    res.status(400).json({ error: 'Password is required.' });
    return;
  }

  const requestedPortal = portal === 'ADMIN' ? 'ADMIN' : 'CUSTOMER';
  const normalizedEmail = (email ?? '').trim().toLowerCase();

  const row = db
    .prepare('SELECT * FROM users WHERE email = ?')
    .get(normalizedEmail) as Record<string, unknown> | undefined;

  if (!row || !verifyPassword(password, String(row.password_hash))) {
    res.status(401).json({ error: 'Invalid email address or password.' });
    return;
  }

  if (!Boolean(row.is_active)) {
    res.status(403).json({ error: 'This account has been deactivated. Contact PRUVO support.' });
    return;
  }

  const user = mapUserRow(row);
  if (requestedPortal === 'ADMIN' && user.role !== 'ADMIN') {
    res.status(403).json({
      error: 'Administrator privileges required. Customer accounts cannot access the Admin Portal.',
    });
    return;
  }
  if (requestedPortal === 'CUSTOMER' && user.role !== 'CUSTOMER') {
    res.status(403).json({
      error: 'Please use the Admin Login tab to sign in to an administrator account.',
    });
    return;
  }

  const persistSession = rememberMe !== false;
  const token = signSessionToken(
    user.id,
    user.role,
    persistSession ? undefined : 24 * 60 * 60 * 1000,
  );
  setSessionCookie(res, token, req, persistSession);
  res.json({ user, token });
});

authRouter.post('/logout', (req, res) => {
  clearSessionCookie(res, req);
  res.json({ message: 'Logged out successfully.' });
});

authRouter.get('/me', (req: AuthenticatedRequest, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  if (!req.user) {
    res.json({ user: null, token: null });
    return;
  }
  const token = signSessionToken(req.user.id, req.user.role);
  res.json({ user: req.user, token });
});

authRouter.post('/forgot-password', (req, res) => {
  const { email } = req.body as { email?: string };
  const emailCheck = validateEmail(email ?? '');
  if (!emailCheck.valid) {
    res.status(400).json({ error: emailCheck.error });
    return;
  }

  const normalizedEmail = (email ?? '').trim().toLowerCase();
  const row = db.prepare('SELECT id, role FROM users WHERE email = ?').get(normalizedEmail) as
    | { id: string; role: string }
    | undefined;

  if (row && row.role === 'CUSTOMER') {
    const token = crypto.randomBytes(20).toString('hex');
    resetTokens.set(token, { userId: row.id, expiresAt: Date.now() + 15 * 60 * 1000 });
    console.log(`[PRUVO Password Reset] One-time reset token for ${normalizedEmail}: ${token}`);
  }

  res.json({
    message:
      'If an account exists for that email address, a password reset instruction has been logged by the server.',
  });
});

authRouter.post('/reset-password', (req, res) => {
  const { token, newPassword, confirmPassword } = req.body as {
    token?: string;
    newPassword?: string;
    confirmPassword?: string;
  };
  if (!token || !resetTokens.has(token)) {
    res.status(400).json({ error: 'Invalid or expired password reset token.' });
    return;
  }
  const entry = resetTokens.get(token)!;
  if (entry.expiresAt < Date.now()) {
    resetTokens.delete(token);
    res.status(400).json({ error: 'Password reset token has expired.' });
    return;
  }
  const passCheck = validatePasswordStrength(newPassword ?? '');
  if (!passCheck.valid) {
    res.status(400).json({ error: passCheck.error });
    return;
  }
  if (newPassword !== confirmPassword) {
    res.status(400).json({ error: 'Passwords do not match.' });
    return;
  }

  db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').run(
    hashPassword(newPassword!),
    new Date().toISOString(),
    entry.userId,
  );
  resetTokens.delete(token);
  res.json({ message: 'Password updated successfully. You can now sign in.' });
});

authRouter.get('/admin-status', (_req, res) => {
  res.json({ hasAdmin: getAdminCount() > 0 });
});

authRouter.post('/bootstrap-admin', (req, res) => {
  if (getAdminCount() > 0) {
    res.status(403).json({ error: 'An administrator account already exists. Public bootstrap is disabled.' });
    return;
  }

  const { bootstrapToken, fullName, email, phone, password } = req.body as {
    bootstrapToken?: string;
    fullName?: string;
    email?: string;
    phone?: string;
    password?: string;
  };

  if (!verifyBootstrapToken(bootstrapToken ?? '')) {
    res.status(403).json({ error: 'Invalid bootstrap token.' });
    return;
  }
  if (!fullName || fullName.trim().length < 2) {
    res.status(400).json({ error: 'Administrator full name is required.' });
    return;
  }
  const emailCheck = validateEmail(email ?? '');
  if (!emailCheck.valid) {
    res.status(400).json({ error: emailCheck.error });
    return;
  }
  const phoneCheck = validateIndianPhone(phone ?? '9800000000');
  if (!phoneCheck.valid) {
    res.status(400).json({ error: phoneCheck.error });
    return;
  }
  const passCheck = validatePasswordStrength(password ?? '');
  if (!passCheck.valid) {
    res.status(400).json({ error: passCheck.error });
    return;
  }

  const normalizedEmail = (email ?? '').trim().toLowerCase();
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(normalizedEmail);
  if (existing) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }

  const now = new Date().toISOString();
  const id = `adm-${crypto.randomUUID()}`;
  db.prepare(
    'INSERT INTO users (id, full_name, email, phone, password_hash, role, is_active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)',
  ).run(
    id,
    fullName.trim(),
    normalizedEmail,
    normalizeIndianPhone(phone ?? '9800000000'),
    hashPassword(password ?? ''),
    'ADMIN',
    now,
    now,
  );

  clearBootstrapToken();
  const row = db
    .prepare('SELECT id, full_name, email, phone, role, is_active, created_at, updated_at FROM users WHERE id = ?')
    .get(id) as Record<string, unknown>;
  const user = mapUserRow(row);
  const token = signSessionToken(user.id, user.role);
  setSessionCookie(res, token, req, true);

  res.status(201).json({ user, token });
});

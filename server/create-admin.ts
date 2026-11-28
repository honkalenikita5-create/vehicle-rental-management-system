import crypto from 'node:crypto';
import { db, initSchema } from './db.ts';
import { hashPassword } from './auth.ts';
import {
  normalizeIndianPhone,
  validateEmail,
  validateIndianPhone,
  validatePasswordStrength,
} from '../src/shared/validation.ts';

function parseArgs(argv: string[]): Record<string, string> {
  const args: Record<string, string> = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token.startsWith('--')) {
      const key = token.slice(2);
      const val = argv[i + 1];
      if (val && !val.startsWith('--')) {
        args[key] = val;
        i += 1;
      }
    }
  }
  return args;
}

initSchema();

const args = parseArgs(process.argv.slice(2));
const name = (args.name ?? process.env.DRIVEEASE_ADMIN_NAME ?? '').trim();
const email = (args.email ?? process.env.DRIVEEASE_ADMIN_EMAIL ?? '').trim().toLowerCase();
const phone = (args.phone ?? process.env.DRIVEEASE_ADMIN_PHONE ?? '9800000000').trim();
const password = args.password ?? process.env.DRIVEEASE_ADMIN_PASSWORD ?? '';

if (!name || name.length < 2) {
  console.error('Error: --name is required (at least 2 characters).');
  process.exit(1);
}

const emailCheck = validateEmail(email);
if (!emailCheck.valid) {
  console.error(`Error: ${emailCheck.error}`);
  process.exit(1);
}

const phoneCheck = validateIndianPhone(phone);
if (!phoneCheck.valid) {
  console.error(`Error: ${phoneCheck.error}`);
  process.exit(1);
}

const passwordCheck = validatePasswordStrength(password);
if (!passwordCheck.valid) {
  console.error(`Error: ${passwordCheck.error}`);
  process.exit(1);
}

const existing = db.prepare('SELECT id, role FROM users WHERE email = ?').get(email) as
  | { id: string; role: string }
  | undefined;

if (existing) {
  console.error(`Error: An account with email ${email} already exists (role: ${existing.role}).`);
  process.exit(1);
}

const now = new Date().toISOString();
const id = `adm-${crypto.randomUUID()}`;
const normalizedPhone = normalizeIndianPhone(phone);
const passwordHash = hashPassword(password);

db.prepare(
  'INSERT INTO users (id, full_name, email, phone, password_hash, role, is_active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)',
).run(id, name, email, normalizedPhone, passwordHash, 'ADMIN', now, now);

console.log(`Administrator account created successfully for ${email} (ID: ${id}).`);

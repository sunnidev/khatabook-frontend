import { z } from 'zod';

const COMMON_PASSWORDS = new Set([
  'password123456789',
  'correct horse battery staple',
  'letmeinletmeinletmein',
  'qwertyuiopasdfgh',
  '12345678901234567890',
  'passwordpassword',
]);

export const emailSchema = z
  .string()
  .max(320, 'Email is too long.')
  .regex(/^[\x20-\x7e]+$/, 'Enter a valid ASCII email address.')
  .transform((v) => v.trim().toLowerCase())
  .pipe(
    z
      .string()
      .email('Enter a valid email address.')
      .max(254, 'Email must be at most 254 characters.')
      .regex(/^[\x21-\x7e]+$/, 'Enter a valid email address.'),
  );

export const loginPasswordSchema = z
  .string()
  .min(1, 'Enter your password.')
  .max(512, 'Password is too long.')
  .refine((p) => Array.from(p.normalize('NFC')).length <= 256, 'Password is too long.');

export const newPasswordSchema = z
  .string()
  .max(512, 'Passphrase is too long.')
  .transform((p) => p.normalize('NFC'))
  .refine((p) => {
    const len = Array.from(p).length;
    return (
      len >= 15 &&
      len <= 256 &&
      p.trim().length > 0 &&
      !COMMON_PASSWORDS.has(p.toLowerCase()) &&
      !/^(.)\1+$/su.test(p) &&
      !/^1234567890\d+$/.test(p)
    );
  }, 'Use a less common passphrase of 15 to 256 characters.');

export const proofSchema = z
  .string()
  .trim()
  .regex(/^[\w-]{43}$/, 'Enter the 43-character proof code.');

export const loginSchema = z.object({
  email: emailSchema,
  password: loginPasswordSchema,
});

export const registerSchema = z
  .object({
    email: emailSchema,
    password: newPasswordSchema,
    confirmPassword: z.string().min(1, 'Confirm your passphrase.'),
  })
  .refine((data) => data.password === data.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Passphrases do not match.',
  });

export const forgotPasswordSchema = z.object({
  email: emailSchema,
});

export const resetPasswordSchema = z
  .object({
    proof: proofSchema,
    password: newPasswordSchema,
    confirmPassword: z.string().min(1, 'Confirm your new passphrase.'),
  })
  .refine((data) => data.password === data.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Passphrases do not match.',
  });

export const verifyEmailSchema = z.object({
  proof: proofSchema,
});

export const changePasswordSchema = z
  .object({
    currentPassword: loginPasswordSchema,
    newPassword: newPasswordSchema,
    confirmNewPassword: z.string().min(1, 'Confirm your new passphrase.'),
  })
  .refine((data) => data.newPassword === data.confirmNewPassword, {
    path: ['confirmNewPassword'],
    message: 'Passphrases do not match.',
  })
  .refine((data) => data.currentPassword !== data.newPassword, {
    path: ['newPassword'],
    message: 'New passphrase must differ from current passphrase.',
  });

export const createBusinessSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Business name must be at least 2 characters.')
    .max(120, 'Business name must be at most 120 characters.'),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(
      /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])$/,
      'Use 2 to 63 lowercase letters, numbers, and hyphens.',
    ),
  timezone: z.string().trim().min(1).max(100),
});

export function slugifyBusinessName(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 63);
}

export const COMMON_TIMEZONES = [
  'Asia/Karachi',
  'UTC',
  'Asia/Dubai',
  'Asia/Riyadh',
  'Europe/London',
  'America/New_York',
] as const;

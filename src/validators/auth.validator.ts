import { z } from 'zod'

// ─── Password Rule ────────────────────────────────────────────────────────────

const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .refine((val) => /[A-Z]/.test(val), {
    message: 'Password must contain at least one uppercase letter',
  })
  .refine((val) => /[0-9]/.test(val), {
    message: 'Password must contain at least one number',
  })

// ─── Schemas ──────────────────────────────────────────────────────────────────

export const registerSchema = z.object({
  name: z.string().min(3, 'Name must be at least 3 characters').trim(),
  email: z.email('Enter a valid email address').toLowerCase().trim(),
  password: passwordSchema,
  phone: z.string().trim().optional(),
  role: z.enum(['USER', 'AGENCY']).default('USER'),
  // Optional host/business name for AGENCY signups (defaults to `name`). Blank counts as missing.
  agencyName: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
    z.string().trim().min(2, 'Host or agency name must be at least 2 characters').max(200, 'Host or agency name must be at most 200 characters').optional(),
  ),
})

export const loginSchema = z.object({
  email: z.email('Enter a valid email address').toLowerCase().trim(),
  password: z.string().min(1, 'Password is required'),
})

export const forgotPasswordSchema = z.object({
  email: z.email('Enter a valid email address').toLowerCase().trim(),
})

export const resetPasswordSchema = z.object({
  token: z.string().min(1, 'Reset token is required'),
  password: passwordSchema,
})


// ─── Inferred Types ───────────────────────────────────────────────────────────


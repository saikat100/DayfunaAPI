import crypto from 'crypto'
import { ipKeyGenerator, rateLimit, RateLimitRequestHandler } from 'express-rate-limit'
import type { Request } from 'express'

const isDev = process.env.NODE_ENV !== 'production'

const envInt = (name: string, fallback: number): number => {
  const n = parseInt(process.env[name] ?? '', 10)
  return Number.isFinite(n) && n > 0 ? n : fallback
}

const WINDOW_MS = 15 * 60 * 1000

/**
 * General limiter, per IP. Mobile users share carrier-grade NAT IPs, so the
 * ceiling is generous (default 600 / 15 min). Override with RATE_LIMIT_GENERAL_MAX.
 */
export const generalLimiter: RateLimitRequestHandler = rateLimit({
  windowMs: WINDOW_MS,
  limit: isDev ? 1000 : envInt('RATE_LIMIT_GENERAL_MAX', 600),
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skip: () => isDev,
  message: { success: false, message: 'Too many requests. Please try again after 15 minutes.' },
})

/** Account-scoped key: IP + target email (or reset token), so one account stays strictly limited. */
const accountKey = (req: Request): string => {
  const body = (req.body ?? {}) as { email?: unknown; token?: unknown }
  const raw =
    typeof body.email === 'string'
      ? body.email.trim().toLowerCase()
      : typeof body.token === 'string'
        ? crypto.createHash('sha256').update(body.token).digest('hex').slice(0, 16)
        : ''
  return `${ipKeyGenerator(req.ip ?? '')}|${raw}`
}

/**
 * Login / forgot-password / reset-password: strict per (IP, email) so brute-forcing
 * one account is capped at ~30 tries / 15 min per IP, while many users behind one
 * carrier IP do not block each other. Override with RATE_LIMIT_AUTH_MAX.
 */
export const authLimiter: RateLimitRequestHandler = rateLimit({
  windowMs: WINDOW_MS,
  limit: isDev ? 1000 : envInt('RATE_LIMIT_AUTH_MAX', 30),
  keyGenerator: accountKey,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skip: () => isDev,
  message: { success: false, message: 'Too many authentication attempts. Please try again after 15 minutes.' },
})

/** Registration has no account to key on yet, so it stays per IP (default 30 / 15 min, RATE_LIMIT_REGISTER_MAX). */
export const registerLimiter: RateLimitRequestHandler = rateLimit({
  windowMs: WINDOW_MS,
  limit: isDev ? 1000 : envInt('RATE_LIMIT_REGISTER_MAX', 30),
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skip: () => isDev,
  message: { success: false, message: 'Too many authentication attempts. Please try again after 15 minutes.' },
})

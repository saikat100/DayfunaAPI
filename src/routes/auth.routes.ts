import { Router } from 'express'
import { authenticateToken } from '../middleware/auth.middleware'
import { authLimiter, registerLimiter } from '../middleware/rateLimiter.middleware'
import { validate } from '../middleware/validate.middleware'
import {
  registerSchema,
  loginSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
} from '../validators/auth.validator'
import {
  register,
  login,
  refresh,
  logout,
  getMe,
  forgotPassword,
  resetPassword,
} from '../controllers/auth.controller'

const router = Router()

// POST /api/v1/auth/register
router.post('/register', registerLimiter, validate(registerSchema), register)

// POST /api/v1/auth/login
router.post('/login', authLimiter, validate(loginSchema), login)

// POST /api/v1/auth/refresh
router.post('/refresh', refresh)

// POST /api/v1/auth/forgot-password
router.post('/forgot-password', authLimiter, validate(forgotPasswordSchema), forgotPassword)

// POST /api/v1/auth/reset-password
router.post('/reset-password', authLimiter, validate(resetPasswordSchema), resetPassword)

// POST /api/v1/auth/logout
router.post('/logout', authenticateToken, logout)

// GET /api/v1/auth/me
router.get('/me', authenticateToken, getMe)

export default router

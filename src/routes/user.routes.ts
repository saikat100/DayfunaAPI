import { Router } from 'express'
import { authenticateToken } from '../middleware/auth.middleware'
import { validate } from '../middleware/validate.middleware'
import { getProfile, updateProfile, getDashboard, deleteAccount } from '../controllers/user.controller'
import { deleteAccountSchema } from '../validators/user.validator'
import { z } from 'zod'

// ─── Update Profile Schema (inline — lightweight) ─────────────────────────────

const updateProfileSchema = z.object({
  name: z
    .string()
    .min(2, 'Name must be at least 2 characters')
    .max(150, 'Name must be at most 150 characters')
    .optional(),
  phone: z
    .string()
    .max(20, 'Phone must be at most 20 characters')
    .optional(),
})

// ─── Router ───────────────────────────────────────────────────────────────────

const router = Router()

// All user routes require a valid JWT
router.use(authenticateToken)

/**
 * GET  /users/profile     – fetch own profile
 * PUT  /users/profile     – update own profile (name, phone)
 * GET  /users/dashboard   – aggregate booking statistics
 * DELETE /users/me        – delete (soft + anonymise) own account; body { password }
 */
router.get('/profile', getProfile)
router.put('/profile', validate(updateProfileSchema), updateProfile)
router.get('/dashboard', getDashboard)
router.delete('/me', validate(deleteAccountSchema), deleteAccount)

export default router

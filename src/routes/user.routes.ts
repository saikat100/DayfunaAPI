import { Router } from 'express'
import { authenticateToken } from '../middleware/auth.middleware'
import { validate } from '../middleware/validate.middleware'
import { getProfile, updateProfile, getDashboard, deleteAccount } from '../controllers/user.controller'
import { deleteAccountSchema } from '../validators/user.validator'
import { userIdParamSchema } from '../validators/report.validator'
import { blockUser, unblockUser, listBlockedUsers } from '../controllers/report.controller'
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
  avatar: z
    .string()
    .trim()
    .url('Avatar must be a valid URL')
    .max(500, 'Avatar URL must be at most 500 characters')
    .refine((v) => v.startsWith('https://'), 'Avatar URL must use https')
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
router.get('/blocked', listBlockedUsers)
router.post('/:id/block', validate(userIdParamSchema, 'params'), blockUser)
router.delete('/:id/block', validate(userIdParamSchema, 'params'), unblockUser)
router.delete('/me', validate(deleteAccountSchema), deleteAccount)

export default router

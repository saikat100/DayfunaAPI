import { Router } from 'express'
import { authenticateToken } from '../middleware/auth.middleware'
import { validate } from '../middleware/validate.middleware'
import { createReport } from '../controllers/report.controller'
import { createReportSchema } from '../validators/report.validator'

const router = Router()

/**
 * POST /api/v1/reports
 * Report a message, review, user or listing.
 * Body: { targetType, targetId, reason, details? }
 */
router.post('/', authenticateToken, validate(createReportSchema), createReport)

export default router

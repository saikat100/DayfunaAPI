import { Router } from 'express'
import { authenticateToken } from '../middleware/auth.middleware'
import { requireRole } from '../middleware/role.middleware'
import {
  getDashboard,
  getUsers,
  getAgencies,
  getServices,
  getBookings,
  updateUserStatus,
  getCommissions,
} from '../controllers/admin.controller'
import { adminListReports, adminUpdateReport } from '../controllers/report.controller'
import { validate } from '../middleware/validate.middleware'
import { updateReportSchema, reportIdParamSchema } from '../validators/report.validator'

// ─── Admin Router ──────────────────────────────────────────────────────────────

const router = Router()

// Every admin route requires a valid JWT with the ADMIN role.
const adminGuard = [authenticateToken, requireRole('ADMIN')]

/**
 * GET /api/v1/admin/dashboard
 * Aggregated platform statistics.
 */
router.get('/dashboard', ...adminGuard, getDashboard)

/**
 * GET /api/v1/admin/users
 * Paginated list of users.
 * Query: page, limit, search, role, isActive
 */
router.get('/users', ...adminGuard, getUsers)

/**
 * GET /api/v1/admin/services
 * Paginated list of services.
 * Query: page, limit, search, categoryId
 */
router.get('/services', ...adminGuard, getServices)

/**
 * GET /api/v1/admin/bookings
 * Paginated list of bookings.
 * Query: page, limit, status, dateFrom, dateTo
 */
router.get('/bookings', ...adminGuard, getBookings)

/**
 * PATCH /api/v1/admin/users/:id/status
 * Toggle a user's active status.
 * Body: { isActive: boolean }
 */
router.patch('/users/:id/status', ...adminGuard, updateUserStatus)

/**
 * GET /api/v1/admin/agencies
 * Paginated list of agencies.
 * Query: page, limit, search, isVerified, isActive
 */
router.get('/agencies', ...adminGuard, getAgencies)

/**
 * GET /api/v1/admin/commissions
 * Paginated list of commissions.
 * Query: page, limit, status, agencyId
 */
router.get('/commissions', ...adminGuard, getCommissions)

/**
 * GET /api/v1/admin/reports
 * Moderation queue. Query: status, targetType, page, limit
 */
router.get('/reports', ...adminGuard, adminListReports)

/**
 * PATCH /api/v1/admin/reports/:id
 * Body: { status?, adminNote? }
 */
router.patch('/reports/:id', ...adminGuard, validate(reportIdParamSchema, 'params'), validate(updateReportSchema), adminUpdateReport)

export default router

import { Router } from 'express'
import {
  getAllServices,
  getFeaturedServices,
  getServiceCities,
  getMyServices,
  getServiceById,
  getServiceBySlug,
  createService,
  updateService,
  deleteService,
  toggleFeaturedService,
  toggleActiveService,
  getServiceAvailability,
  listServiceBlocks,
  createServiceBlock,
  deleteServiceBlock,
} from '../controllers/service.controller'
import { authenticateToken } from '../middleware/auth.middleware'
import { requireRole } from '../middleware/role.middleware'
import { validate } from '../middleware/validate.middleware'
import { createServiceSchema, updateServiceSchema, createBlockSchema } from '../validators/service.validator'

const router = Router()

// ─── Public Routes ─────────────────────────────────────────────────────────────

// GET /api/v1/services
router.get('/', getAllServices)

// GET /api/v1/services/featured  (must appear before /:id to avoid capture)
router.get('/featured', getFeaturedServices)

// GET /api/v1/services/cities  (public; before /:id)
router.get('/cities', getServiceCities)

// GET /api/v1/services/mine  (AGENCY owner, includes inactive; before /:id)
router.get('/mine', authenticateToken, requireRole('AGENCY'), getMyServices)

// GET /api/v1/services/slug/:slug
router.get('/slug/:slug', getServiceBySlug)

// GET /api/v1/services/:id
router.get('/:id', getServiceById)

// GET /api/v1/services/:id/availability?from=&to=
router.get('/:id/availability', getServiceAvailability)

// ─── Host block routes (AGENCY owner) ──────────────────────────────────────────
router.get('/:id/blocks', authenticateToken, requireRole('AGENCY'), listServiceBlocks)
router.post('/:id/blocks', authenticateToken, requireRole('AGENCY'), validate(createBlockSchema), createServiceBlock)
router.delete('/:id/blocks/:blockId', authenticateToken, requireRole('AGENCY'), deleteServiceBlock)

// ─── Agency-Protected Routes ───────────────────────────────────────────────────

// POST /api/v1/services
router.post(
  '/',
  authenticateToken,
  requireRole('AGENCY'),
  validate(createServiceSchema),
  createService,
)

// PATCH /api/v1/services/:id
router.patch(
  '/:id',
  authenticateToken,
  requireRole('AGENCY'),
  validate(updateServiceSchema),
  updateService,
)

// ─── Agency or Admin Routes ────────────────────────────────────────────────────

// DELETE /api/v1/services/:id  (agency deletes own; admin deletes any)
router.delete(
  '/:id',
  authenticateToken,
  requireRole('AGENCY', 'ADMIN'),
  deleteService,
)

// ─── Admin-Only Routes ─────────────────────────────────────────────────────────

// PATCH /api/v1/services/:id/featured
router.patch(
  '/:id/featured',
  authenticateToken,
  requireRole('ADMIN'),
  toggleFeaturedService,
)

// PATCH /api/v1/services/:id/active  (ADMIN toggles any; AGENCY owner sets/toggles own, body { isActive? })
router.patch(
  '/:id/active',
  authenticateToken,
  requireRole('ADMIN', 'AGENCY'),
  toggleActiveService,
)

export default router

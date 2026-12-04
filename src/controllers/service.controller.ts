import { RequestHandler } from 'express'
import { serviceService } from '../services/service.service'
import { addDays, diffDays, parseDateOnly, todayUtc } from '../utils/date.util'
import { ApiResponse } from '../utils/response.util'
import { availabilityQuerySchema, serviceQuerySchema } from '../validators/service.validator'

// ─── Service Controller ────────────────────────────────────────────────────────

/**
 * GET /api/services
 * Public – paginated list of active services with filters.
 */
export const getAllServices: RequestHandler = async (req, res): Promise<void> => {
  try {
    const parseResult = serviceQuerySchema.safeParse(req.query)

    if (!parseResult.success) {
      ApiResponse.error(res, 'Invalid query parameters', 400, parseResult.error.issues)
      return
    }

    const { services, meta } = await serviceService.getAll(parseResult.data)

    ApiResponse.paginated(res, services, meta.total, meta.page, meta.limit, 'Services retrieved successfully')
  } catch (error) {
    ApiResponse.error(res, 'Failed to retrieve listings', 500, error)
  }
}

/**
 * GET /api/v1/services/cities
 * Public – active listings grouped by city: [{ city, count, cover }].
 */
export const getServiceCities: RequestHandler = async (_req, res): Promise<void> => {
  try {
    ApiResponse.success(res, await serviceService.getCities(), 'Cities retrieved successfully')
  } catch (error) {
    ApiResponse.error(res, 'Failed to retrieve cities', 500, error)
  }
}

/**
 * GET /api/v1/services/mine?status=active|inactive|all&page=&limit=
 * Agency only – the caller's own listings, including paused ones.
 */
export const getMyServices: RequestHandler = async (req, res): Promise<void> => {
  try {
    const agencyId = req.user?.agencyId
    if (!agencyId) {
      ApiResponse.error(res, 'Host profile not found for this account', 403)
      return
    }
    const q = req.query as Record<string, string | undefined>
    const page = Math.max(1, parseInt(q.page ?? '1', 10) || 1)
    const limit = Math.min(100, Math.max(1, parseInt(q.limit ?? '10', 10) || 10))
    const status = q.status === 'active' || q.status === 'inactive' ? q.status : 'all'
    const { services, meta } = await serviceService.getMine(agencyId, { page, limit, status })
    ApiResponse.paginated(res, services, meta.total, meta.page, meta.limit, 'Listings retrieved successfully')
  } catch (error) {
    ApiResponse.error(res, 'Failed to retrieve listings', 500, error)
  }
}

/**
 * GET /api/services/featured
 * Public – returns up to N featured services.
 */
export const getFeaturedServices: RequestHandler = async (req, res): Promise<void> => {
  try {
    const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 8
    const safeLimit = isNaN(limit) || limit < 1 ? 8 : Math.min(limit, 50)

    const services = await serviceService.getFeatured(safeLimit)
    ApiResponse.success(res, services, 'Featured services retrieved successfully')
  } catch (error) {
    ApiResponse.error(res, 'Failed to retrieve featured listings', 500, error)
  }
}

/**
 * GET /api/services/:id
 * Public – returns a service by ID with full details.
 */
export const getServiceById: RequestHandler = async (req, res): Promise<void> => {
  try {
    const id = parseInt(String(req.params.id), 10)

    if (isNaN(id)) {
      ApiResponse.error(res, 'Invalid listing ID', 400)
      return
    }

    const service = await serviceService.getById(id)

    if (!service) {
      ApiResponse.error(res, 'Listing not found', 404)
      return
    }

    ApiResponse.success(res, service, 'Service retrieved successfully')
  } catch (error) {
    ApiResponse.error(res, 'Failed to retrieve listing', 500, error)
  }
}

/**
 * GET /api/services/slug/:slug
 * Public – returns a service by its URL slug with full details.
 */
export const getServiceBySlug: RequestHandler = async (req, res): Promise<void> => {
  try {
    const slug = String(req.params.slug)

    if (!slug) {
      ApiResponse.error(res, 'Slug is required', 400)
      return
    }

    const service = await serviceService.getBySlug(slug)

    if (!service) {
      ApiResponse.error(res, 'Listing not found', 404)
      return
    }

    ApiResponse.success(res, service, 'Service retrieved successfully')
  } catch (error) {
    ApiResponse.error(res, 'Failed to retrieve listing', 500, error)
  }
}

/**
 * POST /api/services
 * Agency only – create a new service for the authenticated agency.
 * Body is pre-validated by the validate middleware (createServiceSchema).
 */
export const createService: RequestHandler = async (req, res): Promise<void> => {
  try {
    const agencyId = req.user?.agencyId

    if (!agencyId) {
      ApiResponse.error(res, 'Host profile not found for this account', 403)
      return
    }

    const service = await serviceService.create(agencyId, req.body)

    if (!service) {
      ApiResponse.error(res, 'Host not found or inactive', 404)
      return
    }

    ApiResponse.success(res, service, 'Service created successfully', 201)
  } catch (error) {
    ApiResponse.error(res, 'Failed to create listing', 500, error)
  }
}

/**
 * PATCH /api/services/:id
 * Agency only – update a service owned by the authenticated agency.
 * Body is pre-validated by the validate middleware (updateServiceSchema).
 */
export const updateService: RequestHandler = async (req, res): Promise<void> => {
  try {
    const id = parseInt(String(req.params.id), 10)

    if (isNaN(id)) {
      ApiResponse.error(res, 'Invalid listing ID', 400)
      return
    }

    const agencyId = req.user?.agencyId

    if (!agencyId) {
      ApiResponse.error(res, 'Host profile not found for this account', 403)
      return
    }

    const result = await serviceService.update(id, agencyId, req.body)

    if ('error' in result) {
      if (result.error === 'not_found') {
        ApiResponse.error(res, 'Listing not found', 404)
        return
      }
      if (result.error === 'forbidden') {
        ApiResponse.error(res, 'You do not have permission to update this listing', 403)
        return
      }
      if (result.error === 'paused_by_admin') {
        ApiResponse.error(res, 'This listing was paused by Dayfuna. Contact support.', 403)
        return
      }
    }

    ApiResponse.success(res, result, 'Service updated successfully')
  } catch (error) {
    ApiResponse.error(res, 'Failed to update listing', 500, error)
  }
}

/**
 * DELETE /api/services/:id
 * Agency or Admin – soft-delete a service.
 * Agencies can only delete their own services; admins can delete any.
 */
export const deleteService: RequestHandler = async (req, res): Promise<void> => {
  try {
    const id = parseInt(String(req.params.id), 10)

    if (isNaN(id)) {
      ApiResponse.error(res, 'Invalid listing ID', 400)
      return
    }

    const role = req.user?.role ?? ''
    // For non-admin callers, agencyId must be present
    const agencyId = req.user?.agencyId ?? 0

    if (role !== 'ADMIN' && agencyId === 0) {
      ApiResponse.error(res, 'Host profile not found for this account', 403)
      return
    }

    const result = await serviceService.delete(id, agencyId, role)

    if (!result.deleted) {
      if (result.reason === 'not_found') {
        ApiResponse.error(res, 'Listing not found', 404)
        return
      }
      if (result.reason === 'forbidden') {
        ApiResponse.error(res, 'You do not have permission to delete this listing', 403)
        return
      }
    }

    ApiResponse.success(res, null, 'Service deleted successfully')
  } catch (error) {
    ApiResponse.error(res, 'Failed to delete listing', 500, error)
  }
}

/**
 * PATCH /api/services/:id/featured
 * Admin only – toggle isFeatured flag on a service.
 */
export const toggleFeaturedService: RequestHandler = async (req, res): Promise<void> => {
  try {
    const id = parseInt(String(req.params.id), 10)

    if (isNaN(id)) {
      ApiResponse.error(res, 'Invalid listing ID', 400)
      return
    }

    const service = await serviceService.toggleFeatured(id)

    if (!service) {
      ApiResponse.error(res, 'Listing not found', 404)
      return
    }

    const status = service.isFeatured ? 'featured' : 'unfeatured'
    ApiResponse.success(res, service, `Service ${status} successfully`)
  } catch (error) {
    ApiResponse.error(res, 'Failed to toggle featured status', 500, error)
  }
}

/**
 * PATCH /api/services/:id/active
 * Admin only – toggle isActive flag on a service.
 */
export const toggleActiveService: RequestHandler = async (req, res): Promise<void> => {
  try {
    const id = parseInt(String(req.params.id), 10)

    if (isNaN(id)) {
      ApiResponse.error(res, 'Invalid listing ID', 400)
      return
    }

    let service
    if (req.user?.role === 'ADMIN') {
      service = await serviceService.toggleActive(id)
    } else {
      const agencyId = req.user?.agencyId
      if (!agencyId) {
        ApiResponse.error(res, 'Host profile not found for this account', 403)
        return
      }
      const desired = typeof req.body?.isActive === 'boolean' ? req.body.isActive : undefined
      const result = await serviceService.setActive(id, agencyId, desired)
      if ('error' in result) {
        if (result.error === 'forbidden') {
          ApiResponse.error(res, 'You do not have permission to update this listing', 403)
          return
        }
        if (result.error === 'paused_by_admin') {
          ApiResponse.error(res, 'This listing was paused by Dayfuna. Contact support.', 403)
          return
        }
        service = null
      } else {
        service = result.service
      }
    }

    if (!service) {
      ApiResponse.error(res, 'Listing not found', 404)
      return
    }

    const status = service.isActive ? 'activated' : 'deactivated'
    ApiResponse.success(res, service, `Service ${status} successfully`)
  } catch (error) {
    ApiResponse.error(res, 'Failed to toggle active status', 500, error)
  }
}

// ─── Availability & Host Blocks ────────────────────────────────────────────────

/**
 * GET /api/v1/services/:id/availability?from=YYYY-MM-DD&to=YYYY-MM-DD
 * Public – unavailable date ranges (bookings + host blocks). Defaults: from today, 180 days.
 */
export const getServiceAvailability: RequestHandler = async (req, res): Promise<void> => {
  try {
    const id = parseInt(String(req.params.id), 10)
    if (isNaN(id)) {
      ApiResponse.error(res, 'Invalid listing ID', 400)
      return
    }
    const parsed = availabilityQuerySchema.safeParse(req.query)
    if (!parsed.success) {
      res.status(422).json({
        success: false,
        message: 'Validation failed',
        errors: parsed.error.issues.map((i) => ({ field: i.path.join('.') || 'root', message: i.message })),
      })
      return
    }
    const from = parsed.data.from ? parseDateOnly(parsed.data.from) : todayUtc()
    const to = parsed.data.to ? parseDateOnly(parsed.data.to) : addDays(from, 180)
    if (to < from) {
      ApiResponse.error(res, '`to` must be on or after `from`', 400)
      return
    }
    if (diffDays(from, to) > 800) {
      ApiResponse.error(res, 'Date range is too large. Choose up to 800 days', 400)
      return
    }
    const result = await serviceService.getAvailability(id, from, to)
    if (!result) {
      ApiResponse.error(res, 'Listing not found', 404)
      return
    }
    ApiResponse.success(res, result, 'Availability retrieved successfully')
  } catch (error) {
    ApiResponse.error(res, 'Failed to retrieve availability', 500, error)
  }
}

const resolveOwnedService = async (
  req: Parameters<RequestHandler>[0],
  res: Parameters<RequestHandler>[1],
): Promise<number | null> => {
  const id = parseInt(String(req.params.id), 10)
  if (isNaN(id)) {
    ApiResponse.error(res, 'Invalid listing ID', 400)
    return null
  }
  const agencyId = req.user?.agencyId
  if (!agencyId) {
    ApiResponse.error(res, 'Host profile not found for this account', 403)
    return null
  }
  const owner = await serviceService.assertOwner(id, agencyId)
  if (owner === 'not_found') {
    ApiResponse.error(res, 'Listing not found', 404)
    return null
  }
  if (owner === 'forbidden') {
    ApiResponse.error(res, 'You do not have permission to manage this listing', 403)
    return null
  }
  return id
}

/** GET /api/v1/services/:id/blocks – host only. */
export const listServiceBlocks: RequestHandler = async (req, res): Promise<void> => {
  try {
    const id = await resolveOwnedService(req, res)
    if (id === null) return
    ApiResponse.success(res, await serviceService.listBlocks(id), 'Blocks retrieved successfully')
  } catch (error) {
    ApiResponse.error(res, 'Failed to retrieve blocks', 500, error)
  }
}

/** POST /api/v1/services/:id/blocks – host only. */
export const createServiceBlock: RequestHandler = async (req, res): Promise<void> => {
  try {
    const id = await resolveOwnedService(req, res)
    if (id === null) return
    const result = await serviceService.createBlock(id, req.body)
    if (result.conflict) {
      ApiResponse.error(res, 'These dates overlap an existing booking. Choose a different range', 409)
      return
    }
    ApiResponse.success(res, result.block, 'Dates blocked successfully', 201)
  } catch (error) {
    ApiResponse.error(res, 'Failed to create block', 500, error)
  }
}

/** DELETE /api/v1/services/:id/blocks/:blockId – host only. */
export const deleteServiceBlock: RequestHandler = async (req, res): Promise<void> => {
  try {
    const id = await resolveOwnedService(req, res)
    if (id === null) return
    const blockId = parseInt(String(req.params.blockId), 10)
    if (isNaN(blockId)) {
      ApiResponse.error(res, 'Invalid block ID', 400)
      return
    }
    const ok = await serviceService.deleteBlock(id, blockId)
    if (!ok) {
      ApiResponse.error(res, 'Block not found', 404)
      return
    }
    ApiResponse.success(res, null, 'Block removed successfully')
  } catch (error) {
    ApiResponse.error(res, 'Failed to delete block', 500, error)
  }
}

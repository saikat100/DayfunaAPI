import { RequestHandler } from 'express'
import { ReportService } from '../services/report.service'
import { BlockService } from '../services/block.service'
import { listReportsQuerySchema } from '../validators/report.validator'
import { ApiResponse } from '../utils/response.util'

const fail = (res: Parameters<RequestHandler>[1], error: unknown, fallback: string): void => {
  const e = error as Error & { statusCode?: number }
  if (e.statusCode) {
    ApiResponse.error(res, e.message, e.statusCode)
    return
  }
  ApiResponse.error(res, fallback, 500, error)
}

/** POST /reports */
export const createReport: RequestHandler = async (req, res): Promise<void> => {
  try {
    const report = await ReportService.create(req.user!.id, req.user!.role, req.body)
    ApiResponse.success(res, report, 'Thanks for your report. Our team will review it.', 201)
  } catch (error) {
    fail(res, error, 'Failed to submit report')
  }
}

/** GET /admin/reports */
export const adminListReports: RequestHandler = async (req, res): Promise<void> => {
  try {
    // Express 5 makes req.query read-only, so validate here instead of via the validate() middleware.
    const parsed = listReportsQuerySchema.safeParse(req.query)
    if (!parsed.success) {
      const errors = parsed.error.issues.map((i) => ({ field: i.path.join('.') || 'root', message: i.message }))
      res.status(422).json({ success: false, message: 'Validation failed', errors })
      return
    }
    const result = await ReportService.list(parsed.data)
    ApiResponse.paginated(res, result.data, result.meta.total, result.meta.page, result.meta.limit, 'Reports retrieved successfully')
  } catch (error) {
    fail(res, error, 'Failed to retrieve reports')
  }
}

/** PATCH /admin/reports/:id */
export const adminUpdateReport: RequestHandler = async (req, res): Promise<void> => {
  try {
    const report = await ReportService.update(Number(req.params.id), req.body)
    ApiResponse.success(res, report, 'Report updated successfully')
  } catch (error) {
    fail(res, error, 'Failed to update report')
  }
}

/** POST /users/:id/block */
export const blockUser: RequestHandler = async (req, res): Promise<void> => {
  try {
    const result = await BlockService.block(req.user!.id, Number(req.params.id))
    ApiResponse.success(res, result, 'User blocked')
  } catch (error) {
    fail(res, error, 'Failed to block user')
  }
}

/** DELETE /users/:id/block */
export const unblockUser: RequestHandler = async (req, res): Promise<void> => {
  try {
    const result = await BlockService.unblock(req.user!.id, Number(req.params.id))
    ApiResponse.success(res, result, 'User unblocked')
  } catch (error) {
    fail(res, error, 'Failed to unblock user')
  }
}

/** GET /users/blocked */
export const listBlockedUsers: RequestHandler = async (req, res): Promise<void> => {
  try {
    ApiResponse.success(res, await BlockService.list(req.user!.id), 'Blocked users retrieved successfully')
  } catch (error) {
    fail(res, error, 'Failed to retrieve blocked users')
  }
}

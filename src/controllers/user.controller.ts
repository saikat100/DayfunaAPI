import { RequestHandler } from 'express'
import { UserService } from '../services/user.service'
import { ApiResponse } from '../utils/response.util'
import { AuthError } from '../utils/jwt.util'

// ─── User Controller ──────────────────────────────────────────────────────────

/**
 * GET /users/profile
 * Returns the authenticated user's profile with linked agency data.
 */
export const getProfile: RequestHandler = async (req, res, next): Promise<void> => {
  try {
    const userId = req.user!.id
    const user = await UserService.getProfile(userId)

    if (!user) {
      ApiResponse.error(res, 'User not found', 404)
      return
    }

    ApiResponse.success(res, user, 'Profile retrieved successfully')
  } catch (err) {
    next(err)
  }
}

/**
 * PUT /users/profile
 * Updates name and/or phone for the authenticated user.
 */
export const updateProfile: RequestHandler = async (req, res, next): Promise<void> => {
  try {
    const userId = req.user!.id
    const { name, phone, avatar } = req.body as { name?: string; phone?: string; avatar?: string }

    const updated = await UserService.updateProfile(userId, { name, phone, avatar })

    ApiResponse.success(res, updated, 'Profile updated successfully')
  } catch (err) {
    next(err)
  }
}

/**
 * GET /users/dashboard
 * Returns aggregated booking statistics for the authenticated user.
 */
export const getDashboard: RequestHandler = async (req, res, next): Promise<void> => {
  try {
    const userId = req.user!.id
    const stats = await UserService.getDashboardStats(userId)

    ApiResponse.success(res, stats, 'Dashboard statistics retrieved successfully')
  } catch (err) {
    next(err)
  }
}

/**
 * DELETE /users/me
 * Soft-deletes and anonymises the authenticated user's account.
 */
export const deleteAccount: RequestHandler = async (req, res, next): Promise<void> => {
  try {
    const { password } = req.body as { password: string }
    await UserService.deleteAccount(req.user!.id, password)
    ApiResponse.success(res, null, 'Your account has been deleted')
  } catch (err) {
    if (err instanceof AuthError) {
      // 422 = wrong password: shaped like a validation error, and not 401 so clients don't treat it as an expired session.
      const errors = err.statusCode === 422 ? [{ field: 'password', message: err.message }] : undefined
      ApiResponse.error(res, err.message, err.statusCode, errors)
      return
    }
    next(err)
  }
}

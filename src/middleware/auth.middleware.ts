import { RequestHandler } from 'express'
import { verifyAccessToken } from '../utils/jwt.util'
import { prisma } from '../config/database'

// ─── Authenticate Token ────────────────────────────────────────────────────────

/**
 * Extracts and verifies the Bearer JWT from the Authorization header.
 * On success, attaches the decoded payload to `req.user`.
 * Returns 401 if the header is missing or malformed.
 * Returns 403 if the token is invalid or expired, or if the account was
 * deleted or deactivated after the token was issued.
 */
export const authenticateToken: RequestHandler = async (req, res, next): Promise<void> => {
  const authHeader = req.headers['authorization']

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({
      success: false,
      message: 'Authorization header missing or malformed. Expected: Bearer <token>',
    })
    return
  }

  const token = authHeader.slice(7).trim()

  if (!token) {
    res.status(401).json({
      success: false,
      message: 'Bearer token is empty',
    })
    return
  }

  let payload
  try {
    payload = verifyAccessToken(token)
  } catch {
    res.status(403).json({
      success: false,
      message: 'Token is invalid or has expired',
    })
    return
  }

  try {
    const account = await prisma.user.findUnique({
      where: { id: payload.id },
      select: { isActive: true, deletedAt: true },
    })
    if (!account || account.deletedAt || !account.isActive) {
      res.status(403).json({
        success: false,
        message: 'This account is no longer available',
      })
      return
    }
  } catch (err) {
    next(err)
    return
  }

  req.user = payload
  next()
}

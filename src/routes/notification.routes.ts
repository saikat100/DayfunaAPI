import { Router } from 'express'
import {
  getMyNotifications,
  getUnreadCount,
  markNotificationRead,
  markAllNotificationsRead,
  registerDevice,
  removeDevice,
} from '../controllers/notification.controller'
import { validate } from '../middleware/validate.middleware'
import { registerDeviceSchema } from '../validators/device.validator'
import { authenticateToken } from '../middleware/auth.middleware'

const router = Router()

// All notification routes require authentication
router.use(authenticateToken)

// ── Get current user's notifications ─────────────────────────────────────────
router.get('/', getMyNotifications)

// ── Get unread notifications count ───────────────────────────────────────────
router.get('/unread-count', getUnreadCount)

// ── Register / remove a push device token (mobile) ───────────────────────────
router.post('/devices', validate(registerDeviceSchema), registerDevice)
router.delete('/devices/:token', removeDevice)

// ── Mark all notifications as read ───────────────────────────────────────────
router.patch('/read-all', markAllNotificationsRead)

// ── Mark a single notification as read ───────────────────────────────────────
router.patch('/:id/read', markNotificationRead)

export default router

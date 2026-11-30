import { Router } from 'express'
import { authenticateToken } from '../middleware/auth.middleware'
import { requireRole } from '../middleware/role.middleware'
import {
  getOrCreateChat,
  sendMessage,
  getMessages,
  markRead,
  getUserChats,
  getAgencyChats,
} from '../controllers/chat.controller'

// ─── Chat Router ───────────────────────────────────────────────────────────────

const router = Router()

// All chat routes require authentication.
router.use(authenticateToken)

/**
 * GET /api/v1/chats/my
 * All chats for the authenticated client user.
 */
router.get('/my', requireRole('USER'), getUserChats)

/**
 * GET /api/v1/chats/agency
 * All chats for the authenticated agency.
 */
router.get('/agency', requireRole('AGENCY'), getAgencyChats)

/**
 * POST /api/v1/chats/booking/:bookingId
 * Get or create a chat for the given booking.
 */
router.post('/booking/:bookingId', getOrCreateChat)

/**
 * GET /api/v1/chats/:chatId/messages
 * Paginated message list.
 * Query: page, limit
 */
router.get('/:chatId/messages', getMessages)

/**
 * POST /api/v1/chats/:chatId/messages
 * Send a message.
 * Body: { content, fileUrl?, fileType? }
 */
router.post('/:chatId/messages', sendMessage)

/**
 * PATCH /api/v1/chats/:chatId/read
 * Mark messages in this chat as read for the current user.
 */
router.patch('/:chatId/read', markRead)

export default router

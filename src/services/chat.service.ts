import { prisma } from '../config/database'
import { BlockService } from './block.service'
import { getPaginationParams, buildPaginatedMeta } from '../utils/pagination.util'

/** Unread messages per chat that were not sent by `userId`. */
async function unreadCounts(chatIds: number[], userId: number): Promise<Map<number, number>> {
  if (chatIds.length === 0) return new Map()
  const rows = await prisma.message.groupBy({
    by: ['chatId'],
    where: { chatId: { in: chatIds }, isRead: false, senderId: { not: userId } },
    _count: { _all: true },
  })
  return new Map(rows.map((r) => [r.chatId, r._count._all]))
}

const httpError = (message: string, statusCode: number) => Object.assign(new Error(message), { statusCode })

/** The two participants of a chat: the guest and the host's owner user. */
async function chatParticipants(chatId: number) {
  const chat = await prisma.chat.findUnique({
    where: { id: chatId },
    select: { userId: true, isActive: true, agency: { select: { userId: true } } },
  })
  if (!chat) return null
  return { guestId: chat.userId, hostUserId: chat.agency.userId, isActive: chat.isActive }
}

/** 403 unless the caller is in the chat (or ADMIN). Returns the other participant's user id (or null for admin). */
async function assertChatMember(chatId: number, userId: number, role?: string) {
  const p = await chatParticipants(chatId)
  if (!p) throw httpError('Chat not found or inactive', 404)
  if (role === 'ADMIN') return { p, otherId: null as number | null }
  if (p.guestId !== userId && p.hostUserId !== userId) throw httpError('You do not have access to this chat', 403)
  return { p, otherId: p.guestId === userId ? p.hostUserId : p.guestId }
}

// ─── Chat Service ──────────────────────────────────────────────────────────────

export const ChatService = {

  /**
   * Find the existing chat for a booking or create one.
   * The booking must already exist and carry both userId and agencyId.
   */
  async getOrCreate(bookingId: number) {
    const existing = await prisma.chat.findUnique({
      where: { bookingId },
      include: {
        booking: {
          select: {
            id: true,
            bookingNumber: true,
            status: true,
            service: { select: { id: true, title: true, thumbnail: true } },
          },
        },
        agency: { select: { id: true, name: true, logo: true } },
      },
    })

    if (existing) return existing

    // Resolve booking to get userId / agencyId
    const booking = await prisma.booking.findUnique({
      where: { id: bookingId },
      select: { userId: true, agencyId: true },
    })

    if (!booking) {
      throw new Error('Booking not found')
    }

    return prisma.chat.create({
      data: {
        bookingId,
        userId: booking.userId,
        agencyId: booking.agencyId,
        isActive: true,
      },
      include: {
        booking: {
          select: {
            id: true,
            bookingNumber: true,
            status: true,
            service: { select: { id: true, title: true, thumbnail: true } },
          },
        },
        agency: { select: { id: true, name: true, logo: true } },
      },
    })
  },

  /**
   * Send a message in a chat.
   */
  async sendMessage(
    chatId: number,
    senderId: number,
    senderType: 'USER' | 'AGENCY' | 'ADMIN',
    content: string,
    fileUrl?: string,
    fileType?: string,
  ) {
    // Verify the chat exists and is active
    const chat = await prisma.chat.findUnique({ where: { id: chatId } })
    if (!chat || !chat.isActive) {
      throw new Error('Chat not found or inactive')
    }

    // Only participants (or an admin) may post; blocks in either direction stop new messages.
    const { otherId } = await assertChatMember(chatId, senderId, senderType === 'ADMIN' ? 'ADMIN' : undefined)
    if (otherId !== null) {
      const { aBlockedB, bBlockedA } = await BlockService.between(senderId, otherId)
      if (bBlockedA) throw httpError("You can't message this user", 403)
      if (aBlockedB) throw httpError("You blocked this user. Unblock them to send messages.", 403)
    }

    const [message] = await prisma.$transaction([
      prisma.message.create({
        data: {
          chatId,
          senderId,
          senderType,
          content,
          fileUrl: fileUrl ?? null,
          fileType: fileType ?? null,
          isRead: false,
        },
        include: {
          sender: { select: { id: true, name: true, avatar: true } },
        },
      }),
      // Touch the chat's updatedAt so queries ordered by last activity work
      prisma.chat.update({
        where: { id: chatId },
        data: { updatedAt: new Date() },
      }),
    ])

    return message
  },

  /**
   * Paginated message history for a chat.
   * Most-recent messages are returned first (use client-side reverse if needed).
   */
  async getMessages(chatId: number, params: Record<string, unknown>, userId: number, role?: string) {
    const { page, limit, skip } = getPaginationParams(params)
    await assertChatMember(chatId, userId, role)
    // Hide messages written by users the caller has blocked.
    const blocked = role === 'ADMIN' ? [] : await BlockService.blockedIds(userId)
    const where = { chatId, ...(blocked.length > 0 && { senderId: { notIn: blocked } }) }

    const [total, messages] = await Promise.all([
      prisma.message.count({ where }),
      prisma.message.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
        include: {
          sender: { select: { id: true, name: true, avatar: true } },
        },
      }),
    ])

    return { messages, meta: buildPaginatedMeta(total, page, limit) }
  },

  /**
   * Mark all unread messages in a chat that were NOT sent by `userId` as read.
   * This represents the current user reading the conversation.
   */
  async markRead(chatId: number, userId: number, role?: string) {
    await assertChatMember(chatId, userId, role)
    const now = new Date()
    const result = await prisma.message.updateMany({
      where: {
        chatId,
        isRead: false,
        senderId: { not: userId },
      },
      data: {
        isRead: true,
        readAt: now,
      },
    })

    return { updatedCount: result.count }
  },

  /**
   * All chats for a client user.
   */
  async getUserChats(userId: number) {
    const blocked = await BlockService.blockedIds(userId)
    const chats = await prisma.chat.findMany({
      where: { userId, isActive: true, ...(blocked.length > 0 && { agency: { userId: { notIn: blocked } } }) },
      orderBy: { updatedAt: 'desc' },
      include: {
        booking: {
          select: {
            id: true,
            bookingNumber: true,
            status: true,
            service: { select: { id: true, title: true, thumbnail: true } },
          },
        },
        agency: { select: { id: true, name: true, logo: true } },
        messages: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: {
            id: true,
            content: true,
            fileUrl: true,
            fileType: true,
            isRead: true,
            createdAt: true,
            senderType: true,
          },
        },
      },
    })

    const unread = await unreadCounts(chats.map((c) => c.id), userId)
    type UserChatItem = typeof chats[number]
    return chats.map((chat: UserChatItem) => ({
      ...chat,
      lastMessage: chat.messages[0] ?? null,
      // Messages in this chat not sent by the caller and still unread
      unreadCount: unread.get(chat.id) ?? 0,
      messages: undefined,
    }))
  },

  /**
   * All chats for an agency.
   */
  async getAgencyChats(agencyId: number, callerUserId?: number) {
    const blocked = callerUserId ? await BlockService.blockedIds(callerUserId) : []
    const chats = await prisma.chat.findMany({
      where: { agencyId, isActive: true, ...(blocked.length > 0 && { userId: { notIn: blocked } }) },
      orderBy: { updatedAt: 'desc' },
      include: {
        booking: {
          select: {
            id: true,
            bookingNumber: true,
            status: true,
            service: { select: { id: true, title: true, thumbnail: true } },
            user: { select: { id: true, name: true, avatar: true } },
          },
        },
        messages: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: {
            id: true,
            content: true,
            fileUrl: true,
            fileType: true,
            isRead: true,
            createdAt: true,
            senderType: true,
          },
        },
      },
    })

    const unread = await unreadCounts(chats.map((c) => c.id), callerUserId ?? -1)
    type AgencyChatItem = typeof chats[number]
    return chats.map((chat: AgencyChatItem) => ({
      ...chat,
      lastMessage: chat.messages[0] ?? null,
      // Guest on the booking (chats have no direct user relation)
      user: chat.booking.user,
      unreadCount: unread.get(chat.id) ?? 0,
      messages: undefined,
    }))
  },
}

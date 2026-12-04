import { DevicePlatform, Prisma } from '@prisma/client'
import { prisma } from '../config/database'
import { getPaginationParams, buildPaginatedMeta } from '../utils/pagination.util'

// ─── Types ────────────────────────────────────────────────────────────────────

interface GetNotificationsParams {
  page?: number
  limit?: number
  isRead?: boolean
  sortOrder?: 'asc' | 'desc'
}

// ─── Notification Service ─────────────────────────────────────────────────────

class NotificationService {
  /**
   * Programmatically create a notification for a user.
   */
  async create(
    userId: number,
    type: string,
    title: string,
    message: string,
    data?: Record<string, unknown>,
  ) {
    const notification = await prisma.notification.create({
      data: {
        userId,
        type,
        title,
        message,
        data: (data as Prisma.InputJsonValue) ?? Prisma.JsonNull,
      },
    })

    return notification
  }

  /**
   * Get paginated notifications for a user.
   */
  async getForUser(userId: number, params: GetNotificationsParams) {
    const { page, limit, skip } = getPaginationParams(params as Record<string, unknown>)
    const { isRead, sortOrder = 'desc' } = params

    const where: Prisma.NotificationWhereInput = { userId }
    if (isRead !== undefined) where.isRead = isRead

    const [total, notifications] = await Promise.all([
      prisma.notification.count({ where }),
      prisma.notification.findMany({
        where,
        orderBy: { createdAt: sortOrder },
        skip,
        take: limit,
      }),
    ])

    return {
      data: notifications,
      meta: buildPaginatedMeta(total, page, limit),
    }
  }

  /**
   * Mark a single notification as read.
   * Returns 404 if the notification does not belong to the user.
   */
  async markRead(id: number, userId: number) {
    const notification = await prisma.notification.findFirst({
      where: { id, userId },
    })

    if (!notification) {
      throw Object.assign(new Error('Notification not found'), { statusCode: 404 })
    }

    if (notification.isRead) {
      return notification // Already read – nothing to update
    }

    return prisma.notification.update({
      where: { id },
      data: {
        isRead: true,
        readAt: new Date(),
      },
    })
  }

  /**
   * Mark all unread notifications for a user as read.
   * Returns the count of updated records.
   */
  async markAllRead(userId: number) {
    const result = await prisma.notification.updateMany({
      where: { userId, isRead: false },
      data: {
        isRead: true,
        readAt: new Date(),
      },
    })

    return { updated: result.count }
  }

  /**
   * Get the count of unread notifications for a user.
   */
  async getUnreadCount(userId: number): Promise<{ unreadCount: number }> {
    const count = await prisma.notification.count({
      where: { userId, isRead: false },
    })

    return { unreadCount: count }
  }

  /**
   * Register (or re-assign) a push device token for a user.
   * A token belongs to one device, so it moves to whichever user registers it last.
   */
  async registerDevice(userId: number, token: string, platform: DevicePlatform) {
    return prisma.deviceToken.upsert({
      where: { token },
      create: { userId, token, platform },
      update: { userId, platform },
      select: { id: true, token: true, platform: true, createdAt: true, updatedAt: true },
    })
  }

  /**
   * Remove one of the caller's own device tokens. Idempotent.
   */
  async removeDevice(userId: number, token: string): Promise<void> {
    await prisma.deviceToken.deleteMany({ where: { userId, token } })
  }
}

export const notificationService = new NotificationService()

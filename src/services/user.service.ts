import crypto from 'crypto'
import { prisma } from '../config/database'
import { BookingStatus } from '@prisma/client'
import { comparePassword } from '../utils/hash.util'
import { AuthError } from '../utils/jwt.util'
import { todayUtc } from '../utils/date.util'

const ACTIVE_BOOKING_STATUSES: BookingStatus[] = [
  BookingStatus.PENDING,
  BookingStatus.CONFIRMED,
  BookingStatus.IN_PROGRESS,
]

// ─── User Service ─────────────────────────────────────────────────────────────

export class UserService {
  /**
   * Fetch a user by ID including their linked agency (if any).
   * The password field is omitted from the returned object.
   */
  static async getProfile(userId: number) {
    const user = await prisma.user.findUnique({
      where: { id: userId, deletedAt: null },
      include: {
        agency: {
          select: {
            id: true,
            name: true,
            slug: true,
            logo: true,
            coverImage: true,
            city: true,
            country: true,
            isVerified: true,
            isActive: true,
            rating: true,
            totalReviews: true,
          },
        },
      },
    })

    if (!user) return null

    // Never return credentials or token hashes
    const {
      password: _password,
      refreshToken: _refreshToken,
      passwordResetToken: _passwordResetToken,
      passwordResetExpires: _passwordResetExpires,
      ...safeUser
    } = user
    return safeUser
  }

  /**
   * Update allowed profile fields (name, phone) for a user.
   * Returns the updated user without the password.
   */
  static async updateProfile(
    userId: number,
    data: { name?: string; phone?: string; avatar?: string },
  ) {
    const updated = await prisma.user.update({
      where: { id: userId },
      data: {
        ...(data.name !== undefined && { name: data.name }),
        ...(data.phone !== undefined && { phone: data.phone }),
        ...(data.avatar !== undefined && { avatar: data.avatar }),
      },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        avatar: true,
        role: true,
        isActive: true,
        isEmailVerified: true,
        createdAt: true,
        updatedAt: true,
        agency: {
          select: {
            id: true,
            name: true,
            slug: true,
            logo: true,
            isVerified: true,
          },
        },
      },
    })

    return updated
  }

  /**
   * Aggregate booking statistics for a given user dashboard.
   */
  static async getDashboardStats(userId: number) {
    const [
      totalBookings,
      pending,
      confirmed,
      inProgress,
      completed,
      cancelled,
      spentAggregate,
    ] = await Promise.all([
      prisma.booking.count({ where: { userId } }),
      prisma.booking.count({ where: { userId, status: BookingStatus.PENDING } }),
      prisma.booking.count({ where: { userId, status: BookingStatus.CONFIRMED } }),
      prisma.booking.count({ where: { userId, status: BookingStatus.IN_PROGRESS } }),
      prisma.booking.count({ where: { userId, status: BookingStatus.COMPLETED } }),
      prisma.booking.count({ where: { userId, status: BookingStatus.CANCELLED } }),
      prisma.booking.aggregate({
        where: { userId, status: BookingStatus.COMPLETED },
        _sum: { totalAmount: true },
      }),
    ])

    return {
      totalBookings,
      pending,
      confirmed,
      inProgress,
      completed,
      cancelled,
      totalSpent: Number(spentAggregate._sum.totalAmount ?? 0),
    }
  }

  /**
   * Delete (soft + anonymise) the authenticated user's account.
   * Bookings, payments, reviews and messages are kept for the other party's
   * records; the user's personal data, uploaded document rows and block entries are removed.
   * Throws AuthError 401 on a wrong password and 409 while active bookings exist.
   */
  static async deleteAccount(userId: number, password: string): Promise<void> {
    const user = await prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      include: { agency: { select: { id: true } } },
    })
    if (!user) throw new AuthError('User not found', 404)

    const passwordMatch = await comparePassword(password, user.password)
    if (!passwordMatch) throw new AuthError('Password is incorrect', 422)

    const notEnded = [{ checkOut: null }, { checkOut: { gte: todayUtc() } }]
    const activeWhere = { status: { in: ACTIVE_BOOKING_STATUSES }, OR: notEnded }

    const ownActive = await prisma.booking.count({ where: { userId, ...activeWhere } })
    if (ownActive > 0) {
      throw new AuthError(
        'You have active bookings. Cancel them or wait until they end before deleting your account.',
        409,
      )
    }

    const agencyId = user.agency?.id
    if (user.role === 'AGENCY' && agencyId !== undefined) {
      const hostedActive = await prisma.booking.count({ where: { agencyId, ...activeWhere } })
      if (hostedActive > 0) {
        throw new AuthError(
          'Your listings have active bookings. Decline or complete them before deleting your account.',
          409,
        )
      }
    }

    const now = new Date()
    const placeholderEmail = `deleted-${user.id}-${crypto.randomBytes(6).toString('hex')}@deleted.dayfuna.invalid`

    await prisma.$transaction(async (tx) => {
      if (agencyId !== undefined) {
        await tx.service.updateMany({
          where: { agencyId, deletedAt: null },
          data: { isActive: false, deletedAt: now },
        })
        await tx.agency.update({
          where: { id: agencyId },
          data: {
            name: 'Deleted host',
            description: null,
            logo: null,
            coverImage: null,
            address: null,
            phone: null,
            email: null,
            website: null,
            licenseNumber: null,
            licenseDocument: null,
            isActive: false,
            deletedAt: now,
          },
        })
      }
      await tx.deviceToken.deleteMany({ where: { userId } })
      // Uploaded booking documents: remove the pointers (hosted files cannot be recalled).
      await tx.bookingDocument.deleteMany({ where: { userId } })
      await tx.userBlock.deleteMany({ where: { OR: [{ blockerId: userId }, { blockedId: userId }] } })
      await tx.user.update({
        where: { id: userId },
        data: {
          name: 'Deleted user',
          email: placeholderEmail,
          // Not a valid bcrypt hash, so no password can ever match it.
          password: crypto.randomBytes(32).toString('hex'),
          phone: null,
          avatar: null,
          refreshToken: null,
          passwordResetToken: null,
          passwordResetExpires: null,
          isActive: false,
          deletedAt: now,
        },
      })
    })
  }
}

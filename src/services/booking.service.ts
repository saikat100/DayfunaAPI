import { BookingStatus, Prisma, PropertyType } from '@prisma/client'
import { prisma } from '../config/database'
import { generateBookingNumber } from '../utils/booking.util'
import { diffDays, parseDateOnly, todayUtc } from '../utils/date.util'
import { hasConflict } from './availability.service'
import { getPaginationParams, buildPaginatedMeta } from '../utils/pagination.util'

// ─── Types ────────────────────────────────────────────────────────────────────

interface CreateBookingData {
  serviceId: number
  notes?: string
  scheduledDate?: string | Date
  /** YYYY-MM-DD, required for stay services */
  checkIn?: string
  /** YYYY-MM-DD (exclusive checkout day), required for stay services */
  checkOut?: string
  guests?: number
}

const STAY_TYPES: PropertyType[] = [PropertyType.APARTMENT, PropertyType.HOUSE, PropertyType.HOTEL_ROOM]

interface UpdateBookingStatusData {
  status: BookingStatus
  cancellationReason?: string
}

interface GetBookingsParams {
  page?: number
  limit?: number
  status?: BookingStatus
  search?: string
  sortBy?: string
  sortOrder?: 'asc' | 'desc'
}

const COMMISSION_RATE = 0.10

// ─── Booking Includes ─────────────────────────────────────────────────────────

const bookingIncludes = {
  service: {
    select: {
      id: true,
      title: true,
      slug: true,
      thumbnail: true,
      price: true,
      priceType: true,
      currency: true,
      propertyType: true,
      city: true,
      area: true,
      address: true,
      checkInTime: true,
      checkOutTime: true,
      cancellationPolicy: true,
    },
  },
  agency: {
    select: {
      id: true,
      name: true,
      slug: true,
      logo: true,
      email: true,
      phone: true,
      isVerified: true,
    },
  },
  user: {
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      avatar: true,
    },
  },
  payment: {
    select: {
      id: true,
      amount: true,
      currency: true,
      method: true,
      status: true,
      transactionId: true,
      paidAt: true,
    },
  },
  // Lets clients show "Rate your stay" / "Open chat" without extra calls.
  review: {
    select: { id: true, rating: true, comment: true, createdAt: true },
  },
  chat: {
    select: { id: true },
  },
} satisfies Prisma.BookingInclude

// ─── Booking Service ──────────────────────────────────────────────────────────

class BookingService {
  /**
   * Create a new booking for a user.
   * Also creates a Commission record at 10% of totalAmount.
   */
  async create(userId: number, data: CreateBookingData) {
    const service = await prisma.service.findFirst({
      where: { id: data.serviceId, isActive: true, deletedAt: null },
      select: {
        id: true,
        agencyId: true,
        price: true,
        priceType: true,
        currency: true,
        title: true,
        propertyType: true,
        minNights: true,
        maxNights: true,
        maxGuests: true,
        cleaningFee: true,
      },
    })

    if (!service) {
      throw Object.assign(new Error('Listing not found or no longer available'), { statusCode: 404 })
    }

    const isStay = service.propertyType !== null && STAY_TYPES.includes(service.propertyType)

    let totalAmount: Prisma.Decimal = service.price
    let stay: {
      checkIn: Date
      checkOut: Date
      nights: number
      nightlyRate: Prisma.Decimal
      cleaningFee: Prisma.Decimal
    } | null = null

    if (isStay) {
      if (!data.checkIn || !data.checkOut || !data.guests) {
        throw Object.assign(new Error('Check-in date, check-out date and guest count are required for this listing'), { statusCode: 422 })
      }
      const checkIn = parseDateOnly(data.checkIn)
      const checkOut = parseDateOnly(data.checkOut)
      if (isNaN(checkIn.getTime()) || isNaN(checkOut.getTime())) {
        throw Object.assign(new Error('Enter valid check-in and check-out dates'), { statusCode: 422 })
      }
      if (checkIn < todayUtc()) {
        throw Object.assign(new Error('Check-in date cannot be in the past'), { statusCode: 422 })
      }
      if (checkOut <= checkIn) {
        throw Object.assign(new Error('Check-out must be after check-in'), { statusCode: 422 })
      }
      const nights = diffDays(checkIn, checkOut)
      if (nights < service.minNights) {
        throw Object.assign(new Error(`Minimum stay is ${service.minNights} night(s)`), { statusCode: 422 })
      }
      if (service.maxNights !== null && nights > service.maxNights) {
        throw Object.assign(new Error(`Maximum stay is ${service.maxNights} night(s)`), { statusCode: 422 })
      }
      if (service.maxGuests !== null && data.guests > service.maxGuests) {
        throw Object.assign(new Error(`This listing accommodates at most ${service.maxGuests} guest(s)`), { statusCode: 422 })
      }

      const nightlyRate = service.price
      const cleaningFee = service.cleaningFee
      totalAmount = nightlyRate.mul(nights).add(cleaningFee)
      stay = { checkIn, checkOut, nights, nightlyRate, cleaningFee }
    } else if (data.guests && service.priceType === 'PER_PERSON') {
      totalAmount = service.price.mul(data.guests)
    }

    const commissionAmount = new Prisma.Decimal(totalAmount.toNumber() * COMMISSION_RATE).toDecimalPlaces(2)

    const booking = await prisma.$transaction(async (tx) => {
      if (stay) {
        // Serialise concurrent bookings for the same service, then re-check overlap.
        await tx.$queryRaw`SELECT id FROM services WHERE id = ${service.id} FOR UPDATE`
        if (await hasConflict(tx, service.id, stay.checkIn, stay.checkOut)) {
          throw Object.assign(new Error('These dates are no longer available. Choose different dates'), { statusCode: 409 })
        }
      }

      const created = await tx.booking.create({
        data: {
          bookingNumber: generateBookingNumber(),
          userId,
          serviceId: data.serviceId,
          agencyId: service.agencyId,
          totalAmount,
          currency: service.currency,
          notes: data.notes ?? null,
          scheduledDate: stay ? stay.checkIn : data.scheduledDate ? new Date(data.scheduledDate) : null,
          status: BookingStatus.PENDING,
          guests: data.guests ?? null,
          ...(stay && {
            checkIn: stay.checkIn,
            checkOut: stay.checkOut,
            nights: stay.nights,
            nightlyRate: stay.nightlyRate,
            cleaningFee: stay.cleaningFee,
          }),
          commission: {
            create: {
              agencyId: service.agencyId,
              amount: commissionAmount,
              rate: COMMISSION_RATE,
            },
          },
        },
        include: bookingIncludes,
      })

      await tx.agency.update({
        where: { id: service.agencyId },
        data: { totalBookings: { increment: 1 } },
      })

      return created
    })

    return booking
  }

  /**
   * Get paginated list of bookings.
   * - USER role: filtered to own bookings
   * - AGENCY role: filtered to agency bookings
   * - ADMIN role: all bookings
   */
  async getAll(params: GetBookingsParams, role: string, userId: number) {
    const { page, limit, skip } = getPaginationParams(params as Record<string, unknown>)
    const { status, search, sortBy = 'createdAt', sortOrder = 'desc' } = params

    const where: Prisma.BookingWhereInput = {}

    if (role === 'USER') {
      where.userId = userId
    } else if (role === 'AGENCY') {
      const agency = await prisma.agency.findFirst({ where: { userId }, select: { id: true } })
      if (!agency) {
        throw Object.assign(new Error('Host profile not found'), { statusCode: 404 })
      }
      where.agencyId = agency.id
    }

    if (status) {
      where.status = status
    }

    if (search) {
      where.OR = [
        { bookingNumber: { contains: search } },
        { user: { name: { contains: search } } },
        { service: { title: { contains: search } } },
      ]
    }

    const orderBy: Prisma.BookingOrderByWithRelationInput = {
      [sortBy]: sortOrder,
    }

    const [total, bookings] = await Promise.all([
      prisma.booking.count({ where }),
      prisma.booking.findMany({
        where,
        include: bookingIncludes,
        orderBy,
        skip,
        take: limit,
      }),
    ])

    return {
      data: bookings,
      meta: buildPaginatedMeta(total, page, limit),
    }
  }

  /**
   * Get a single booking by ID, with access control by role.
   */
  async getById(id: number, userId: number, role: string) {
    const booking = await prisma.booking.findUnique({
      where: { id },
      include: {
        ...bookingIncludes,
        commission: {
          select: {
            id: true,
            amount: true,
            rate: true,
            status: true,
            paidAt: true,
          },
        },
        documents: {
          select: {
            id: true,
            name: true,
            fileUrl: true,
            fileType: true,
            fileSize: true,
            isRequired: true,
            uploadedAt: true,
          },
        },
      },
    })

    if (!booking) {
      throw Object.assign(new Error('Booking not found'), { statusCode: 404 })
    }

    if (role === 'USER' && booking.userId !== userId) {
      throw Object.assign(new Error('Access denied'), { statusCode: 403 })
    }

    if (role === 'AGENCY') {
      const agency = await prisma.agency.findFirst({ where: { userId }, select: { id: true } })
      if (!agency || booking.agencyId !== agency.id) {
        throw Object.assign(new Error('Access denied'), { statusCode: 403 })
      }
    }

    // Commission is a host/admin figure; guests never see it (web does not read it).
    if (role === 'USER') {
      const { commission: _commission, ...rest } = booking
      return rest as typeof booking
    }

    return booking
  }

  /**
   * Update booking status with business-rule enforcement.
   *
   * Allowed transitions:
   *   PENDING  -> CONFIRMED    : AGENCY only
   *   CONFIRMED -> IN_PROGRESS : AGENCY only
   *   IN_PROGRESS -> COMPLETED : AGENCY or ADMIN
   *   CONFIRMED -> COMPLETED   : AGENCY or ADMIN
   *   PENDING  -> CANCELLED    : USER, AGENCY, ADMIN
   *   CONFIRMED -> CANCELLED   : AGENCY, ADMIN
   *   IN_PROGRESS -> CANCELLED : AGENCY, ADMIN
   *   any      -> CANCELLED    : ADMIN
   */
  async updateStatus(
    id: number,
    data: UpdateBookingStatusData,
    actorId: number,
    role: string,
  ) {
    const booking = await prisma.booking.findUnique({ where: { id } })

    if (!booking) {
      throw Object.assign(new Error('Booking not found'), { statusCode: 404 })
    }

    const { status, cancellationReason } = data
    const current = booking.status

    // Resolve agency ID when actor is AGENCY
    let agencyId: number | null = null
    if (role === 'AGENCY') {
      const agency = await prisma.agency.findFirst({ where: { userId: actorId }, select: { id: true } })
      if (!agency) {
        throw Object.assign(new Error('Host profile not found'), { statusCode: 404 })
      }
      agencyId = agency.id

      if (booking.agencyId !== agencyId) {
        throw Object.assign(new Error('Access denied'), { statusCode: 403 })
      }
    }

    // ── Enforce transition rules ──────────────────────────────────────────────
    switch (status) {
      case BookingStatus.CONFIRMED:
        if (role !== 'AGENCY') {
          throw Object.assign(new Error('Only the host can confirm a booking request'), { statusCode: 403 })
        }
        if (current !== BookingStatus.PENDING) {
          throw Object.assign(
            new Error(`Cannot confirm a booking with status ${current}`),
            { statusCode: 422 },
          )
        }
        break

      case BookingStatus.IN_PROGRESS:
        if (role !== 'AGENCY') {
          throw Object.assign(new Error('Only the host can mark a stay as in progress'), { statusCode: 403 })
        }
        if (current !== BookingStatus.CONFIRMED) {
          throw Object.assign(
            new Error(`Cannot set IN_PROGRESS from status ${current}`),
            { statusCode: 422 },
          )
        }
        break

      case BookingStatus.COMPLETED:
        if (role !== 'AGENCY' && role !== 'ADMIN') {
          throw Object.assign(new Error('Only the host or an admin can complete a booking'), { statusCode: 403 })
        }
        if (current !== BookingStatus.IN_PROGRESS && current !== BookingStatus.CONFIRMED) {
          throw Object.assign(
            new Error(`Cannot complete a booking with status ${current}`),
            { statusCode: 422 },
          )
        }
        // Stays cannot be completed before the guest's check-in day (legacy/non-stay bookings have no checkIn).
        if (booking.checkIn && booking.checkIn.getTime() > todayUtc().getTime()) {
          throw Object.assign(
            new Error('This stay cannot be completed before the check-in date'),
            { statusCode: 422 },
          )
        }
        break

      case BookingStatus.CANCELLED:
        if (role === 'USER') {
          if (booking.userId !== actorId) {
            throw Object.assign(new Error('Access denied'), { statusCode: 403 })
          }
          if (current !== BookingStatus.PENDING) {
            throw Object.assign(
              new Error('Guests can only cancel a request that is still pending'),
              { statusCode: 422 },
            )
          }
        } else if (role !== 'AGENCY' && role !== 'ADMIN') {
          throw Object.assign(new Error('You do not have permission to cancel this booking'), { statusCode: 403 })
        }
        break

      default:
        throw Object.assign(new Error(`Invalid target status: ${status}`), { statusCode: 422 })
    }

    // ── Build update payload ──────────────────────────────────────────────────
    const updateData: Prisma.BookingUpdateInput = { status }

    if (status === BookingStatus.COMPLETED) {
      updateData.completedAt = new Date()
    }

    if (status === BookingStatus.CANCELLED) {
      updateData.cancelledAt = new Date()
      if (cancellationReason) {
        updateData.cancellationReason = cancellationReason
      }
    }

    const updated = await prisma.booking.update({
      where: { id },
      data: updateData,
      include: bookingIncludes,
    })

    return updated
  }
}

export const bookingService = new BookingService()

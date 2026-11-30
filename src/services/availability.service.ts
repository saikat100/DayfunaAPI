import { BookingStatus, Prisma } from '@prisma/client'
import { prisma } from '../config/database'
import { addDays, formatDateOnly } from '../utils/date.util'

/** Booking statuses that occupy the calendar. */
export const BLOCKING_STATUSES: BookingStatus[] = [
  BookingStatus.PENDING,
  BookingStatus.CONFIRMED,
  BookingStatus.IN_PROGRESS,
]

type Db = Prisma.TransactionClient | typeof prisma

/**
 * Prisma filter matching bookings whose stay [checkIn, checkOut) overlaps [from, to).
 * A guest may check in on the day another guest checks out.
 */
export const bookingOverlapWhere = (from: Date, to: Date): Prisma.BookingWhereInput => ({
  status: { in: BLOCKING_STATUSES },
  checkIn: { not: null, lt: to },
  checkOut: { not: null, gt: from },
})

/** Host blocks cover startDate..endDate inclusive (nights). */
export const blockOverlapWhere = (from: Date, to: Date): Prisma.ServiceBlockWhereInput => ({
  startDate: { lt: to },
  endDate: { gte: from },
})

/** True if the half-open range [checkIn, checkOut) collides with a booking or block. */
export async function hasConflict(db: Db, serviceId: number, checkIn: Date, checkOut: Date): Promise<boolean> {
  const [booking, block] = await Promise.all([
    db.booking.findFirst({
      where: { serviceId, ...bookingOverlapWhere(checkIn, checkOut) },
      select: { id: true },
    }),
    db.serviceBlock.findFirst({
      where: { serviceId, ...blockOverlapWhere(checkIn, checkOut) },
      select: { id: true },
    }),
  ])
  return booking !== null || block !== null
}

export interface UnavailableRange {
  /** First unavailable night (YYYY-MM-DD). */
  startDate: string
  /** Last unavailable night, inclusive (YYYY-MM-DD). A guest may check out the following day. */
  endDate: string
  type: 'booking' | 'block'
  reason?: string | null
}

/** Unavailable nights for a service within [from, to] (inclusive window). */
export async function getUnavailableRanges(serviceId: number, from: Date, to: Date): Promise<UnavailableRange[]> {
  const windowEnd = addDays(to, 1) // exclusive
  const [bookings, blocks] = await Promise.all([
    prisma.booking.findMany({
      where: { serviceId, ...bookingOverlapWhere(from, windowEnd) },
      select: { checkIn: true, checkOut: true },
      orderBy: { checkIn: 'asc' },
    }),
    prisma.serviceBlock.findMany({
      where: { serviceId, ...blockOverlapWhere(from, windowEnd) },
      select: { startDate: true, endDate: true, reason: true },
      orderBy: { startDate: 'asc' },
    }),
  ])

  const ranges: UnavailableRange[] = [
    ...bookings.map((b) => ({
      startDate: formatDateOnly(b.checkIn!),
      endDate: formatDateOnly(addDays(b.checkOut!, -1)),
      type: 'booking' as const,
    })),
    ...blocks.map((b) => ({
      startDate: formatDateOnly(b.startDate),
      endDate: formatDateOnly(b.endDate),
      type: 'block' as const,
      reason: b.reason,
    })),
  ]
  return ranges.sort((a, b) => a.startDate.localeCompare(b.startDate))
}

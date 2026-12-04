import { Prisma } from '@prisma/client'
import { prisma } from '../config/database'
import { parseDateOnly } from '../utils/date.util'
import { bookingOverlapWhere, blockOverlapWhere, getUnavailableRanges, BLOCKING_STATUSES } from './availability.service'
import { generateUniqueSlug } from '../utils/slug.util'
import { getPaginationParams, buildPaginatedMeta } from '../utils/pagination.util'
import {
  CreateServiceInput,
  UpdateServiceInput,
  ServiceQueryInput,
} from '../validators/service.validator'

// ─── Shared Selects ────────────────────────────────────────────────────────────

/**
 * Minimal agency fields included in list and detail responses.
 */
const agencySelect = {
  id: true,
  name: true,
  slug: true,
  logo: true,
  isVerified: true,
  rating: true,
  city: true,
  country: true,
} as const

/**
 * Minimal category fields.
 */
const categorySelect = {
  id: true,
  name: true,
  slug: true,
  icon: true,
} as const

/**
 * Review fields included in detail responses.
 */
const reviewSelect = {
  id: true,
  rating: true,
  comment: true,
  reply: true,
  repliedAt: true,
  createdAt: true,
  user: {
    select: {
      id: true,
      name: true,
      avatar: true,
    },
  },
} as const

// ─── Where / OrderBy helpers ───────────────────────────────────────────────────

type SortOrder = 'asc' | 'desc'

interface ServiceOrderBy {
  price?: SortOrder
  rating?: SortOrder
  createdAt?: SortOrder
}

/** Map validated stay fields onto Prisma data. `undefined` keys are left untouched. */
function stayData(data: CreateServiceInput | UpdateServiceInput) {
  const pick = <T,>(v: T | undefined) => v
  return {
    propertyType: pick(data.propertyType),
    address: pick(data.address),
    city: pick(data.city),
    area: pick(data.area),
    ...(data.country !== undefined && { country: data.country }),
    latitude: pick(data.latitude),
    longitude: pick(data.longitude),
    maxGuests: pick(data.maxGuests),
    bedrooms: pick(data.bedrooms),
    beds: pick(data.beds),
    bathrooms: pick(data.bathrooms),
    ...(data.amenities !== undefined && {
      amenities: (data.amenities && data.amenities.length > 0 ? data.amenities : Prisma.DbNull) as Prisma.InputJsonValue,
    }),
    checkInTime: pick(data.checkInTime),
    checkOutTime: pick(data.checkOutTime),
    ...(data.minNights !== undefined && { minNights: data.minNights }),
    maxNights: pick(data.maxNights),
    ...(data.cleaningFee !== undefined && { cleaningFee: String(data.cleaningFee) }),
    houseRules: pick(data.houseRules),
    ...(data.cancellationPolicy !== undefined && { cancellationPolicy: data.cancellationPolicy }),
    ...(data.thumbnail !== undefined && { thumbnail: data.thumbnail }),
    ...(data.gallery !== undefined && {
      gallery: (data.gallery && data.gallery.length > 0 ? data.gallery : Prisma.DbNull) as Prisma.InputJsonValue,
    }),
  }
}

let citiesCache: { data: { city: string; count: number; cover: string | null }[]; expires: number } | null = null

// ─── Service Service ───────────────────────────────────────────────────────────

export const serviceService = {
  /**
   * Return a paginated list of active services with optional filters.
   * Includes agency summary and category for each service.
   */
  async getAll(params: ServiceQueryInput) {
    const {
      page, limit, categoryId, agencyId, minPrice, maxPrice, isFeatured, search, sortBy, sortOrder,
      city, area, propertyType, minGuests, bedrooms, amenities, checkIn, checkOut,
    } = params

    const { skip } = getPaginationParams({ page, limit })

    const and: Prisma.ServiceWhereInput[] = []
    if (search) {
      and.push({ OR: [{ title: { contains: search } }, { city: { contains: search } }, { area: { contains: search } }] })
    }
    for (const a of amenities ?? []) {
      and.push({ amenities: { array_contains: a } })
    }
    if (checkIn && checkOut) {
      const from = parseDateOnly(checkIn)
      const to = parseDateOnly(checkOut)
      if (!isNaN(from.getTime()) && !isNaN(to.getTime()) && to > from) {
        and.push({
          NOT: {
            OR: [
              { bookings: { some: bookingOverlapWhere(from, to) } },
              { blocks: { some: blockOverlapWhere(from, to) } },
            ],
          },
        })
      }
    }

    const where: Prisma.ServiceWhereInput = {
      isActive: true,
      deletedAt: null,
      ...(categoryId !== undefined && { categoryId }),
      ...(agencyId !== undefined && { agencyId }),
      ...(isFeatured !== undefined && { isFeatured }),
      ...(city && { city }),
      ...(area && { area }),
      ...(propertyType && { propertyType }),
      ...(minGuests !== undefined && !isNaN(minGuests) && { maxGuests: { gte: minGuests } }),
      ...(bedrooms !== undefined && !isNaN(bedrooms) && { bedrooms: { gte: bedrooms } }),
      ...((minPrice !== undefined || maxPrice !== undefined) && {
        price: {
          ...(minPrice !== undefined && { gte: String(minPrice) }),
          ...(maxPrice !== undefined && { lte: String(maxPrice) }),
        },
      }),
      ...(and.length > 0 && { AND: and }),
    }

    const orderBy: ServiceOrderBy =
      sortBy === 'price'
        ? { price: sortOrder }
        : sortBy === 'rating'
        ? { rating: sortOrder }
        : { createdAt: sortOrder }

    const [services, total] = await Promise.all([
      prisma.service.findMany({ where, skip, take: limit, orderBy, include: { agency: { select: agencySelect }, category: { select: categorySelect } } }),
      prisma.service.count({ where }),
    ])

    return {
      services,
      meta: buildPaginatedMeta(total, page, limit),
    }
  },

  /**
   * Return full service details by slug, including agency, category, and the
   * 5 most recent published reviews.
   */
  async getBySlug(slug: string) {
    const service = await prisma.service.findFirst({
      where: { slug, isActive: true, deletedAt: null },
      include: {
        agency: { select: agencySelect },
        category: { select: categorySelect },
        reviews: {
          where: { isPublished: true },
          orderBy: { createdAt: 'desc' },
          take: 5,
          select: reviewSelect,
        },
      },
    })

    return service
  },

  /**
   * Return full service details by ID, including agency, category, and the
   * 5 most recent published reviews.
   */
  async getById(id: number) {
    const service = await prisma.service.findFirst({
      where: { id, isActive: true, deletedAt: null },
      include: {
        agency: { select: agencySelect },
        category: { select: categorySelect },
        reviews: {
          where: { isPublished: true },
          orderBy: { createdAt: 'desc' },
          take: 5,
          select: reviewSelect,
        },
      },
    })

    return service
  },

  /**
   * Return up to `limit` featured active services sorted by rating descending.
   */
  async getFeatured(limit = 8) {
    const services = await prisma.service.findMany({
      where: { isFeatured: true, isActive: true, deletedAt: null },
      take: limit,
      orderBy: { rating: 'desc' },
      include: {
        agency: { select: agencySelect },
        category: { select: categorySelect },
      },
    })

    return services
  },

  /**
   * Create a new service for the given agency.
   * Validates that the agency exists, auto-generates a unique slug from the
   * service title, and stores features/requirements as JSON.
   *
   * Returns `null` if the agency does not exist.
   */
  async create(agencyId: number, data: CreateServiceInput) {
    const agency = await prisma.agency.findUnique({
      where: { id: agencyId },
      select: { id: true },
    })

    if (!agency) {
      return null
    }

    const slug = await generateUniqueSlug(data.title, async (candidate) => {
      const existing = await prisma.service.findUnique({
        where: { slug: candidate },
        select: { id: true },
      })
      return existing !== null
    })

    // Prisma Decimal fields accept numeric strings directly; JSON nullable
    // fields accept null or a plain JS value (array in this case).
    const service = await prisma.service.create({
      data: {
        agencyId,
        categoryId: data.categoryId,
        title: data.title,
        slug,
        description: data.description,
        price: String(data.price),
        priceType: data.priceType,
        currency: data.currency,
        duration: data.duration ?? null,
        durationUnit: data.durationUnit ?? null,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        features: (data.features && data.features.length > 0 ? data.features : null) as any,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        requirements: (data.requirements && data.requirements.length > 0 ? data.requirements : null) as any,
        isActive: true,
        isFeatured: false,
        ...stayData(data),
      },
      include: {
        agency: { select: agencySelect },
        category: { select: categorySelect },
      },
    })

    return service
  },

  /**
   * Update a service. Only the owning agency may update (agencyId is checked).
   *
   * Returns:
   *  - the updated service record on success
   *  - `{ error: 'not_found' }` when the service does not exist
   *  - `{ error: 'forbidden' }` when the caller is not the owner
   */
  async update(id: number, agencyId: number, data: UpdateServiceInput) {
    // Owners may edit their own paused (inactive) listings; others still get 404 for inactive ones.
    const existing = await prisma.service.findFirst({
      where: { id, deletedAt: null },
      select: { id: true, agencyId: true, isActive: true, deactivatedByAdmin: true },
    })

    if (!existing || (!existing.isActive && existing.agencyId !== agencyId)) {
      return { error: 'not_found' as const }
    }

    if (existing.agencyId !== agencyId) {
      return { error: 'forbidden' as const }
    }

    if (existing.deactivatedByAdmin && data.isActive === true) {
      return { error: 'paused_by_admin' as const }
    }

    // If title is being changed, regenerate a unique slug
    let slug: string | undefined
    if (data.title) {
      slug = await generateUniqueSlug(data.title, async (candidate) => {
        const collision = await prisma.service.findFirst({
          where: { slug: candidate, id: { not: id } },
          select: { id: true },
        })
        return collision !== null
      })
    }

    const updated = await prisma.service.update({
      where: { id },
      data: {
        ...(data.title !== undefined && { title: data.title }),
        ...(slug !== undefined && { slug }),
        ...(data.categoryId !== undefined && { categoryId: data.categoryId }),
        ...(data.description !== undefined && { description: data.description }),
        ...(data.price !== undefined && { price: String(data.price) }),
        ...(data.priceType !== undefined && { priceType: data.priceType }),
        ...(data.currency !== undefined && { currency: data.currency }),
        ...(data.duration !== undefined && { duration: data.duration }),
        ...(data.durationUnit !== undefined && { durationUnit: data.durationUnit }),
        ...(data.features !== undefined && {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          features: (data.features.length > 0 ? data.features : null) as any,
        }),
        ...(data.requirements !== undefined && {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          requirements: (data.requirements.length > 0 ? data.requirements : null) as any,
        }),
        ...(data.isActive !== undefined && { isActive: data.isActive }),
        ...stayData(data),
      },
      include: {
        agency: { select: agencySelect },
        category: { select: categorySelect },
      },
    })

    return updated
  },

  /**
   * Soft-delete a service.
   * - Agency owners can only delete their own services.
   * - Admins (role === 'ADMIN') can delete any service.
   *
   * Returns:
   *  - `{ deleted: true }` on success
   *  - `{ deleted: false, reason: 'not_found' }` when not found
   *  - `{ deleted: false, reason: 'forbidden' }` when the caller lacks permission
   */
  async delete(id: number, agencyId: number, role: string) {
    const service = await prisma.service.findFirst({
      where: { id, deletedAt: null },
      select: { id: true, agencyId: true },
    })

    if (!service) {
      return { deleted: false, reason: 'not_found' as const }
    }

    if (role !== 'ADMIN' && service.agencyId !== agencyId) {
      return { deleted: false, reason: 'forbidden' as const }
    }

    await prisma.service.update({
      where: { id },
      data: { isActive: false, deletedAt: new Date() },
    })

    return { deleted: true as const }
  },

  /**
   * Toggle the isFeatured flag for a service (admin only operation).
   * Returns the updated service or null if not found.
   */
  async toggleFeatured(id: number) {
    const service = await prisma.service.findFirst({
      where: { id, deletedAt: null },
      select: { id: true, isFeatured: true },
    })

    if (!service) {
      return null
    }

    const updated = await prisma.service.update({
      where: { id },
      data: { isFeatured: !service.isFeatured },
      include: {
        agency: { select: agencySelect },
        category: { select: categorySelect },
      },
    })

    return updated
  },

  /**
   * Toggle the isActive flag for a service (admin only operation).
   * Returns the updated service or null if not found.
   */
  async toggleActive(id: number) {
    const service = await prisma.service.findFirst({
      where: { id, deletedAt: null },
      select: { id: true, isActive: true },
    })

    if (!service) {
      return null
    }

    const updated = await prisma.service.update({
      where: { id },
      // Admin pausing marks the listing so the host cannot resume it; admin re-activating clears the mark.
      data: { isActive: !service.isActive, deactivatedByAdmin: service.isActive },
      include: {
        agency: { select: agencySelect },
        category: { select: categorySelect },
      },
    })

    return updated
  },

  /**
   * Owner-only list of an agency's own listings, including paused (inactive) ones.
   * `status`: active | inactive | all (default all).
   */
  async getMine(agencyId: number, params: { page: number; limit: number; status: 'active' | 'inactive' | 'all' }) {
    const { page, limit, status } = params
    const { skip } = getPaginationParams({ page, limit })
    const where: Prisma.ServiceWhereInput = {
      agencyId,
      deletedAt: null,
      ...(status === 'active' && { isActive: true }),
      ...(status === 'inactive' && { isActive: false }),
    }
    const [services, total] = await Promise.all([
      prisma.service.findMany({
        where, skip, take: limit, orderBy: { createdAt: 'desc' },
        include: { agency: { select: agencySelect }, category: { select: categorySelect } },
      }),
      prisma.service.count({ where }),
    ])
    return { services, meta: buildPaginatedMeta(total, page, limit) }
  },

  /**
   * Owner (or admin) sets/toggles isActive. `desired` undefined = toggle.
   * A host cannot re-activate a listing an admin paused (`deactivatedByAdmin`).
   */
  async setActive(id: number, agencyId: number | null, desired?: boolean) {
    const service = await prisma.service.findFirst({
      where: { id, deletedAt: null },
      select: { id: true, agencyId: true, isActive: true, deactivatedByAdmin: true },
    })
    if (!service) return { error: 'not_found' as const }
    if (agencyId !== null && service.agencyId !== agencyId) return { error: 'forbidden' as const }
    if (service.deactivatedByAdmin && (desired ?? !service.isActive) === true) {
      return { error: 'paused_by_admin' as const }
    }
    const updated = await prisma.service.update({
      where: { id },
      data: { isActive: desired ?? !service.isActive },
      include: { agency: { select: agencySelect }, category: { select: categorySelect } },
    })
    return { service: updated }
  },

  /** Active listings grouped by city: `[{ city, count, cover }]`, cached for 5 minutes. */
  async getCities() {
    if (citiesCache && citiesCache.expires > Date.now()) return citiesCache.data
    const rows = await prisma.service.findMany({
      where: { isActive: true, deletedAt: null, city: { not: null } },
      select: { city: true, thumbnail: true },
      orderBy: [{ isFeatured: 'desc' }, { rating: 'desc' }, { totalReviews: 'desc' }, { id: 'asc' }],
    })
    const map = new Map<string, { city: string; count: number; cover: string | null }>()
    for (const r of rows) {
      const city = r.city?.trim()
      if (!city) continue
      const entry = map.get(city) ?? { city, count: 0, cover: null }
      entry.count += 1
      if (!entry.cover && r.thumbnail) entry.cover = r.thumbnail
      map.set(city, entry)
    }
    const data = [...map.values()].sort((a, b) => b.count - a.count || a.city.localeCompare(b.city))
    citiesCache = { data, expires: Date.now() + 5 * 60 * 1000 }
    return data
  },

  /** Unavailable ranges (bookings + host blocks) for a public availability calendar. */
  async getAvailability(id: number, from: Date, to: Date) {
    const service = await prisma.service.findFirst({
      where: { id, isActive: true, deletedAt: null },
      select: { id: true, minNights: true, maxNights: true, propertyType: true },
    })
    if (!service) return null
    const unavailable = await getUnavailableRanges(id, from, to)
    return {
      serviceId: id,
      from: from.toISOString().slice(0, 10),
      to: to.toISOString().slice(0, 10),
      minNights: service.minNights,
      maxNights: service.maxNights,
      unavailable,
    }
  },

  /** Ownership check for host block endpoints. */
  async assertOwner(id: number, agencyId: number) {
    const service = await prisma.service.findFirst({ where: { id, deletedAt: null }, select: { id: true, agencyId: true } })
    if (!service) return 'not_found' as const
    if (service.agencyId !== agencyId) return 'forbidden' as const
    return 'ok' as const
  },

  async listBlocks(serviceId: number) {
    return prisma.serviceBlock.findMany({ where: { serviceId }, orderBy: { startDate: 'asc' } })
  },

  /** Returns `{ conflict: true }` when the range overlaps an active booking. */
  async createBlock(serviceId: number, data: { startDate: string; endDate: string; reason?: string | null }) {
    const startDate = parseDateOnly(data.startDate)
    const endDate = parseDateOnly(data.endDate)
    const endExclusive = new Date(endDate.getTime() + 24 * 60 * 60 * 1000)
    const clash = await prisma.booking.findFirst({
      where: { serviceId, ...bookingOverlapWhere(startDate, endExclusive), status: { in: BLOCKING_STATUSES } },
      select: { id: true },
    })
    if (clash) return { conflict: true as const }
    const block = await prisma.serviceBlock.create({
      data: { serviceId, startDate, endDate, reason: data.reason ?? null },
    })
    return { conflict: false as const, block }
  },

  async deleteBlock(serviceId: number, blockId: number) {
    const res = await prisma.serviceBlock.deleteMany({ where: { id: blockId, serviceId } })
    return res.count > 0
  },
}

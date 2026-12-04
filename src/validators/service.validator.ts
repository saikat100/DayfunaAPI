import { z } from 'zod'

// ─── Price Type Enum ───────────────────────────────────────────────────────────

const PriceTypeEnum = z.enum(['FIXED', 'HOURLY', 'CUSTOM', 'PER_NIGHT', 'PER_PERSON'])

const PropertyTypeEnum = z.enum(['APARTMENT', 'HOUSE', 'HOTEL_ROOM', 'TRAVEL_PACKAGE'])
const CancellationPolicyEnum = z.enum(['FLEXIBLE', 'MODERATE', 'STRICT'])
const TimeString = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Time must be HH:mm (24h)')
const nonNegInt = z.number().int().min(0)

/** Stay / location fields shared by create and update (all optional). */
const stayFields = {
  propertyType: PropertyTypeEnum.optional().nullable(),
  address: z.string().max(300).optional().nullable(),
  city: z.string().max(100).optional().nullable(),
  area: z.string().max(100).optional().nullable(),
  country: z.string().max(100).optional().nullable(),
  latitude: z.number().min(-90).max(90).optional().nullable(),
  longitude: z.number().min(-180).max(180).optional().nullable(),
  maxGuests: z.number().int().positive().max(100).optional().nullable(),
  bedrooms: nonNegInt.max(100).optional().nullable(),
  beds: nonNegInt.max(200).optional().nullable(),
  bathrooms: nonNegInt.max(100).optional().nullable(),
  amenities: z.array(z.string().min(1).max(60)).max(100).optional().nullable(),
  checkInTime: TimeString.optional().nullable(),
  checkOutTime: TimeString.optional().nullable(),
  minNights: z.number().int().positive().max(365).optional(),
  maxNights: z.number().int().positive().max(365).optional().nullable(),
  cleaningFee: z.number().min(0).optional(),
  houseRules: z.string().max(5000).optional().nullable(),
  cancellationPolicy: CancellationPolicyEnum.optional(),
  thumbnail: z.string().trim().url('Thumbnail must be a valid URL').max(500).optional().nullable(),
  gallery: z.array(z.string().trim().url('Gallery entries must be valid URLs').max(500)).max(30).optional().nullable(),
}

// ─── Create Service Schema ─────────────────────────────────────────────────────

export const createServiceSchema = z.object({
  title: z
    .string()
    .min(3, 'Title must be at least 3 characters')
    .max(250, 'Title must be at most 250 characters')
    .trim(),

  categoryId: z
    .number()
    .int('categoryId must be an integer')
    .positive('categoryId must be a positive integer'),

  description: z
    .string()
    .min(10, 'Description must be at least 10 characters')
    .trim(),

  price: z
    .float64()
    .positive('Price must be a positive number'),

  priceType: PriceTypeEnum.default('FIXED'),

  currency: z
    .string()
    .min(3, 'Currency must be a valid 3-letter code')
    .max(10, 'Currency code must be at most 10 characters')
    .toUpperCase()
    .default('USD'),

  duration: z
    .number()
    .int('Duration must be an integer')
    .positive('Duration must be positive')
    .optional()
    .nullable(),

  durationUnit: z
    .string()
    .max(30, 'Duration unit must be at most 30 characters')
    .optional()
    .nullable(),

  features: z
    .array(z.string().min(1, 'Feature entry cannot be empty').max(500, 'Feature entry too long'))
    .optional()
    .default([]),

  requirements: z
    .array(z.string().min(1, 'Requirement entry cannot be empty').max(500, 'Requirement entry too long'))
    .optional()
    .default([]),

  ...stayFields,
})

// ─── Update Service Schema ─────────────────────────────────────────────────────

export const updateServiceSchema = z.object({
  title: z
    .string()
    .min(3, 'Title must be at least 3 characters')
    .max(250, 'Title must be at most 250 characters')
    .trim()
    .optional(),

  categoryId: z
    .number()
    .int('categoryId must be an integer')
    .positive('categoryId must be a positive integer')
    .optional(),

  description: z
    .string()
    .min(10, 'Description must be at least 10 characters')
    .trim()
    .optional(),

  price: z
    .float64()
    .positive('Price must be a positive number')
    .optional(),

  priceType: PriceTypeEnum.optional(),

  currency: z
    .string()
    .min(3, 'Currency must be a valid 3-letter code')
    .max(10, 'Currency code must be at most 10 characters')
    .toUpperCase()
    .optional(),

  duration: z
    .number()
    .int('Duration must be an integer')
    .positive('Duration must be positive')
    .optional()
    .nullable(),

  durationUnit: z
    .string()
    .max(30, 'Duration unit must be at most 30 characters')
    .optional()
    .nullable(),

  features: z
    .array(z.string().min(1, 'Feature entry cannot be empty').max(500, 'Feature entry too long'))
    .optional(),

  requirements: z
    .array(z.string().min(1, 'Requirement entry cannot be empty').max(500, 'Requirement entry too long'))
    .optional(),

  isActive: z
    .boolean()
    .optional(),

  ...stayFields,
})

// ─── Service Query Filter Schema ───────────────────────────────────────────────

export const serviceQuerySchema = z.object({
  page: z
    .string()
    .optional()
    .transform((v) => (v ? parseInt(v, 10) : 1)),

  limit: z
    .string()
    .optional()
    .transform((v) => (v ? parseInt(v, 10) : 10)),

  categoryId: z
    .string()
    .optional()
    .transform((v) => (v ? parseInt(v, 10) : undefined)),

  agencyId: z
    .string()
    .optional()
    .transform((v) => (v ? parseInt(v, 10) : undefined)),

  minPrice: z
    .string()
    .optional()
    .transform((v) => (v ? parseFloat(v) : undefined)),

  maxPrice: z
    .string()
    .optional()
    .transform((v) => (v ? parseFloat(v) : undefined)),

  isFeatured: z
    .string()
    .optional()
    .transform((v) => {
      if (v === 'true') return true
      if (v === 'false') return false
      return undefined
    }),

  search: z.string().optional(),

  city: z.string().trim().optional(),
  area: z.string().trim().optional(),
  propertyType: PropertyTypeEnum.optional(),
  minGuests: z.string().optional().transform((v) => (v ? parseInt(v, 10) : undefined)),
  bedrooms: z.string().optional().transform((v) => (v ? parseInt(v, 10) : undefined)),
  amenities: z
    .string()
    .optional()
    .transform((v) => (v ? v.split(',').map((a) => a.trim()).filter(Boolean) : undefined)),
  checkIn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Check-in must be YYYY-MM-DD').optional(),
  checkOut: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Check-out must be YYYY-MM-DD').optional(),

  sortBy: z
    .enum(['price', 'rating', 'createdAt'])
    .optional()
    .default('createdAt'),

  sortOrder: z
    .enum(['asc', 'desc'])
    .optional()
    .default('desc'),
})

// ─── Inferred Types ────────────────────────────────────────────────────────────

export type CreateServiceInput = z.infer<typeof createServiceSchema>
export type UpdateServiceInput = z.infer<typeof updateServiceSchema>
export type ServiceQueryInput = z.infer<typeof serviceQuerySchema>

// ─── Availability / Blocks ─────────────────────────────────────────────────────

const DateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD').refine((v) => !isNaN(Date.parse(v)), 'Invalid date')

export const availabilityQuerySchema = z.object({
  from: DateOnly.optional(),
  to: DateOnly.optional(),
})

export const createBlockSchema = z
  .object({
    startDate: DateOnly,
    endDate: DateOnly,
    reason: z.string().max(300).optional().nullable(),
  })
  .refine((v) => v.endDate >= v.startDate, { message: 'endDate must be on or after startDate', path: ['endDate'] })

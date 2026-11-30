import { z } from 'zod'

// ─── Create Booking Schema ────────────────────────────────────────────────────

export const createBookingSchema = z.object({
  serviceId: z
    .number()
    .int('serviceId must be an integer')
    .positive('serviceId must be a positive integer'),

  notes: z
    .string()
    .max(1000, 'Notes must be at most 1000 characters')
    .optional(),

  scheduledDate: z
    .iso.datetime('scheduledDate must be a valid ISO 8601 datetime')
    .optional(),

  // Stay fields (required by the service layer for APARTMENT / HOUSE / HOTEL_ROOM services)
  checkIn: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'checkIn must be YYYY-MM-DD')
    .refine((v) => !isNaN(Date.parse(v)), 'checkIn must be a valid date')
    .optional(),

  checkOut: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'checkOut must be YYYY-MM-DD')
    .refine((v) => !isNaN(Date.parse(v)), 'checkOut must be a valid date')
    .optional(),

  guests: z
    .number()
    .int('guests must be an integer')
    .positive('guests must be at least 1')
    .max(100, 'guests is too large')
    .optional(),
})

export type CreateBookingInput = z.infer<typeof createBookingSchema>

// ─── Update Booking Status Schema ─────────────────────────────────────────────

export const updateStatusSchema = z.object({
  status: z.enum(['CONFIRMED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'], {
    error: 'status must be one of: CONFIRMED, IN_PROGRESS, COMPLETED, CANCELLED',
  }),

  cancellationReason: z
    .string()
    .max(500, 'Cancellation reason must be at most 500 characters')
    .optional(),
})

export type UpdateStatusInput = z.infer<typeof updateStatusSchema>

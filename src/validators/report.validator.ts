import { z } from 'zod'

export const createReportSchema = z.object({
  targetType: z.enum(['MESSAGE', 'REVIEW', 'USER', 'SERVICE']),
  targetId: z.coerce.number().int().positive('targetId must be a positive integer'),
  reason: z.enum(['SPAM', 'HARASSMENT', 'INAPPROPRIATE', 'SCAM', 'OTHER']),
  details: z.string().trim().max(1000, 'Details must be at most 1000 characters').optional(),
})

export const updateReportSchema = z
  .object({
    status: z.enum(['OPEN', 'REVIEWED', 'ACTIONED', 'DISMISSED']).optional(),
    adminNote: z.string().trim().max(2000, 'Note must be at most 2000 characters').optional(),
  })
  .refine((v) => v.status !== undefined || v.adminNote !== undefined, 'Provide a status or an adminNote')

export const listReportsQuerySchema = z.object({
  status: z.enum(['OPEN', 'REVIEWED', 'ACTIONED', 'DISMISSED']).optional(),
  targetType: z.enum(['MESSAGE', 'REVIEW', 'USER', 'SERVICE']).optional(),
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
})

export const userIdParamSchema = z.object({
  id: z.coerce.number().int().positive('Invalid user ID'),
})

export const reportIdParamSchema = z.object({
  id: z.coerce.number().int().positive('Invalid report ID'),
})

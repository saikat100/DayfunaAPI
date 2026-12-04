import { Prisma, ReportReason, ReportStatus, ReportTargetType } from '@prisma/client'
import { prisma } from '../config/database'
import { getPaginationParams, buildPaginatedMeta } from '../utils/pagination.util'

const httpError = (message: string, statusCode: number) => Object.assign(new Error(message), { statusCode })

interface CreateReportInput {
  targetType: ReportTargetType
  targetId: number
  reason: ReportReason
  details?: string
}

export const ReportService = {
  /** Validate that the target exists and that the reporter may legitimately see it. */
  async assertReportable(reporterId: number, role: string, targetType: ReportTargetType, targetId: number) {
    switch (targetType) {
      case 'MESSAGE': {
        const msg = await prisma.message.findUnique({
          where: { id: targetId },
          select: { senderId: true, chat: { select: { userId: true, agency: { select: { userId: true } } } } },
        })
        if (!msg) throw httpError('Message not found', 404)
        const member = msg.chat.userId === reporterId || msg.chat.agency.userId === reporterId
        if (!member && role !== 'ADMIN') throw httpError('You cannot report this message', 403)
        if (msg.senderId === reporterId) throw httpError('You cannot report your own message', 422)
        return
      }
      case 'REVIEW': {
        const review = await prisma.review.findFirst({
          where: { id: targetId, isPublished: true },
          select: { userId: true },
        })
        if (!review) throw httpError('Review not found', 404)
        if (review.userId === reporterId) throw httpError('You cannot report your own review', 422)
        return
      }
      case 'SERVICE': {
        const service = await prisma.service.findFirst({
          where: { id: targetId, isActive: true, deletedAt: null },
          select: { agency: { select: { userId: true } } },
        })
        if (!service) throw httpError('Listing not found', 404)
        if (service.agency.userId === reporterId) throw httpError('You cannot report your own listing', 422)
        return
      }
      case 'USER': {
        const user = await prisma.user.findFirst({ where: { id: targetId, deletedAt: null }, select: { id: true } })
        if (!user) throw httpError('User not found', 404)
        if (user.id === reporterId) throw httpError('You cannot report yourself', 422)
        return
      }
    }
  },

  async create(reporterId: number, role: string, input: CreateReportInput) {
    await this.assertReportable(reporterId, role, input.targetType, input.targetId)

    const duplicate = await prisma.report.findFirst({
      where: { reporterId, targetType: input.targetType, targetId: input.targetId, status: 'OPEN' },
      select: { id: true },
    })
    if (duplicate) throw httpError('You have already reported this. Our team is reviewing it.', 409)

    return prisma.report.create({
      data: {
        reporterId,
        targetType: input.targetType,
        targetId: input.targetId,
        reason: input.reason,
        details: input.details || null,
      },
      select: { id: true, targetType: true, targetId: true, reason: true, details: true, status: true, createdAt: true },
    })
  },

  // ─── Admin ────────────────────────────────────────────────────────────────

  async targetSummaries(reports: { targetType: ReportTargetType; targetId: number }[]) {
    const ids = (t: ReportTargetType) => reports.filter((r) => r.targetType === t).map((r) => r.targetId)
    const [messages, reviews, users, services] = await Promise.all([
      prisma.message.findMany({
        where: { id: { in: ids('MESSAGE') } },
        select: { id: true, chatId: true, content: true, fileUrl: true, createdAt: true, sender: { select: { id: true, name: true } } },
      }),
      prisma.review.findMany({
        where: { id: { in: ids('REVIEW') } },
        select: { id: true, rating: true, comment: true, serviceId: true, createdAt: true, user: { select: { id: true, name: true } } },
      }),
      prisma.user.findMany({
        where: { id: { in: ids('USER') } },
        select: { id: true, name: true, email: true, role: true, isActive: true, deletedAt: true },
      }),
      prisma.service.findMany({
        where: { id: { in: ids('SERVICE') } },
        select: { id: true, title: true, agencyId: true, isActive: true, deactivatedByAdmin: true },
      }),
    ])
    const map = (rows: { id: number }[]) => new Map(rows.map((r) => [r.id, r]))
    return {
      MESSAGE: map(messages), REVIEW: map(reviews), USER: map(users), SERVICE: map(services),
    } as Record<ReportTargetType, Map<number, unknown>>
  },

  async list(params: { status?: ReportStatus; targetType?: ReportTargetType; page?: number; limit?: number }) {
    const { page, limit, skip } = getPaginationParams(params as Record<string, unknown>)
    const where: Prisma.ReportWhereInput = {
      ...(params.status && { status: params.status }),
      ...(params.targetType && { targetType: params.targetType }),
    }
    const [total, reports] = await Promise.all([
      prisma.report.count({ where }),
      prisma.report.findMany({
        where, orderBy: { createdAt: 'desc' }, skip, take: limit,
        include: { reporter: { select: { id: true, name: true, email: true, avatar: true } } },
      }),
    ])
    const summaries = await this.targetSummaries(reports)
    const data = reports.map((r) => ({ ...r, target: summaries[r.targetType].get(r.targetId) ?? null }))
    return { data, meta: buildPaginatedMeta(total, page, limit) }
  },

  async update(id: number, data: { status?: ReportStatus; adminNote?: string }) {
    const existing = await prisma.report.findUnique({ where: { id }, select: { id: true } })
    if (!existing) throw httpError('Report not found', 404)
    return prisma.report.update({
      where: { id },
      data: {
        ...(data.status !== undefined && { status: data.status }),
        ...(data.adminNote !== undefined && { adminNote: data.adminNote || null }),
      },
      include: { reporter: { select: { id: true, name: true, email: true, avatar: true } } },
    })
  },
}

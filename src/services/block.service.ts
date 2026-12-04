import { prisma } from '../config/database'

const httpError = (message: string, statusCode: number) => Object.assign(new Error(message), { statusCode })

const userSummary = { id: true, name: true, avatar: true } as const

export const BlockService = {
  /** Ids of users `userId` has blocked. */
  async blockedIds(userId: number): Promise<number[]> {
    const rows = await prisma.userBlock.findMany({ where: { blockerId: userId }, select: { blockedId: true } })
    return rows.map((r) => r.blockedId)
  },

  /** Direction-aware lookup: did `a` block `b`, and did `b` block `a`? */
  async between(a: number, b: number) {
    const rows = await prisma.userBlock.findMany({
      where: { OR: [{ blockerId: a, blockedId: b }, { blockerId: b, blockedId: a }] },
      select: { blockerId: true },
    })
    return { aBlockedB: rows.some((r) => r.blockerId === a), bBlockedA: rows.some((r) => r.blockerId === b) }
  },

  async block(blockerId: number, blockedId: number) {
    if (blockerId === blockedId) throw httpError('You cannot block yourself', 422)
    const target = await prisma.user.findFirst({
      where: { id: blockedId, deletedAt: null },
      select: { ...userSummary, role: true },
    })
    if (!target) throw httpError('User not found', 404)
    if (target.role === 'ADMIN') throw httpError('This user cannot be blocked', 422)

    await prisma.userBlock.upsert({
      where: { blockerId_blockedId: { blockerId, blockedId } },
      create: { blockerId, blockedId },
      update: {},
    })
    return { blocked: true, user: { id: target.id, name: target.name, avatar: target.avatar } }
  },

  async unblock(blockerId: number, blockedId: number) {
    await prisma.userBlock.deleteMany({ where: { blockerId, blockedId } })
    return { blocked: false }
  },

  async list(blockerId: number) {
    const rows = await prisma.userBlock.findMany({
      where: { blockerId, blocked: { deletedAt: null } },
      orderBy: { createdAt: 'desc' },
      include: { blocked: { select: userSummary } },
    })
    return rows.map((r) => ({ ...r.blocked, blockedAt: r.createdAt }))
  },
}

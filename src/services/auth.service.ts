import { prisma } from '../config/database'
import { hashPassword, comparePassword } from '../utils/hash.util'
import {
  generateAccessToken,
  generateRefreshToken,
  verifyRefreshToken,
  AuthError,
} from '../utils/jwt.util'
import { generateUniqueSlug } from '../utils/slug.util'
import { JWTPayload } from '../types'

// ─── Types ────────────────────────────────────────────────────────────────────

// Mirror of the Prisma-generated User model (all scalar fields)
export interface UserRecord {
  id: number
  name: string
  email: string
  password: string
  phone: string | null
  avatar: string | null
  role: string
  isActive: boolean
  isEmailVerified: boolean
  emailVerifiedAt: Date | null
  refreshToken: string | null
  createdAt: Date
  updatedAt: Date
  deletedAt: Date | null
}

// Mirror of the Prisma-generated Agency model
export interface AgencyRecord {
  id: number
  userId: number
  name: string
  slug: string
  description: string | null
  logo: string | null
  coverImage: string | null
  address: string | null
  city: string | null
  country: string | null
  phone: string | null
  email: string | null
  website: string | null
  isVerified: boolean
  isActive: boolean
  licenseNumber: string | null
  licenseDocument: string | null
  rating: number
  totalReviews: number
  totalBookings: number
  createdAt: Date
  updatedAt: Date
  deletedAt: Date | null
}

export type SanitizedUser = Omit<UserRecord, 'password' | 'refreshToken'>

export type SanitizedUserWithAgency = SanitizedUser & {
  agency: AgencyRecord | null
}

export interface RegisterData {
  name: string
  email: string
  password: string
  phone?: string
  role?: 'USER' | 'AGENCY'
}

export interface LoginResult {
  user: SanitizedUser
  accessToken: string
  refreshToken: string
}

export interface RefreshResult {
  accessToken: string
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

const sanitizeUser = (user: UserRecord): SanitizedUser => {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { password, refreshToken, ...safe } = user
  return safe
}

const sanitizeUserWithAgency = (
  user: UserRecord & { agency: AgencyRecord | null },
): SanitizedUserWithAgency => {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { password, refreshToken, ...safe } = user
  return { ...safe, agency: user.agency }
}

const buildJwtPayload = (user: UserRecord, agencyId?: number): JWTPayload => {
  const payload: JWTPayload = {
    id: user.id,
    email: user.email,
    role: user.role,
  }
  if (agencyId !== undefined) {
    payload.agencyId = agencyId
  }
  return payload
}

// ─── Service ──────────────────────────────────────────────────────────────────

export const authService = {
  /**
   * Register a new user. If role is AGENCY, a stub agency record is created
   * using a unique slug derived from the user's name.
   */
  async register(data: RegisterData): Promise<LoginResult> {
    const { name, email, password, phone, role = 'USER' } = data

    const existing = await prisma.user.findUnique({ where: { email } })
    if (existing) {
      throw new AuthError('An account with this email already exists', 409)
    }

    const hashed = await hashPassword(password)

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const user = await (prisma.user.create as any)({
      data: {
        name,
        email,
        password: hashed,
        phone: phone ?? null,
        role: role === 'AGENCY' ? 'AGENCY' : 'USER',
      },
    }) as UserRecord

    if (role === 'AGENCY') {
      const agencyName = (data as any).agencyName || name
      const slug = await generateUniqueSlug(agencyName, async (candidate) => {
        const hit = await prisma.agency.findUnique({ where: { slug: candidate } })
        return hit !== null
      })
      await prisma.agency.create({
        data: { userId: user.id, name: agencyName, slug } as any,
      })
    }

    const payload = buildJwtPayload(user)
    const accessToken = generateAccessToken(payload)
    const refreshToken = generateRefreshToken(payload)

    await prisma.user.update({
      where: { id: user.id },
      data: { refreshToken },
    })

    return { user: sanitizeUser(user), accessToken, refreshToken }
  },

  /**
   * Authenticate a user and return tokens.
   */
  async login(email: string, password: string): Promise<LoginResult> {
    const user = await prisma.user.findUnique({ where: { email } }) as UserRecord | null

    if (!user) {
      throw new AuthError('Invalid email or password', 401)
    }

    if (!user.isActive) {
      throw new AuthError('This account has been deactivated', 403)
    }

    const passwordMatch = await comparePassword(password, user.password)
    if (!passwordMatch) {
      throw new AuthError('Invalid email or password', 401)
    }

    // Resolve agencyId if the user owns an agency
    let agencyId: number | undefined
    if (user.role === 'AGENCY') {
      const agency = await prisma.agency.findUnique({
        where: { userId: user.id },
        select: { id: true },
      })
      if (agency) {
        agencyId = agency.id
      }
    }

    const payload = buildJwtPayload(user, agencyId)
    const accessToken = generateAccessToken(payload)
    const refreshToken = generateRefreshToken(payload)

    await prisma.user.update({
      where: { id: user.id },
      data: { refreshToken },
    })

    return {
      user: sanitizeUser(user),
      accessToken,
      refreshToken,
    }
  },

  /**
   * Issue a new access token using a valid refresh token.
   */
  async refreshToken(token: string): Promise<RefreshResult> {
    const payload = verifyRefreshToken(token)

    const user = await prisma.user.findUnique({ where: { id: payload.id } }) as UserRecord | null

    if (!user || user.refreshToken !== token) {
      throw new AuthError('Invalid or expired refresh token', 401)
    }

    if (!user.isActive) {
      throw new AuthError('This account has been deactivated', 403)
    }

    let agencyId: number | undefined
    if (user.role === 'AGENCY') {
      const agency = await prisma.agency.findUnique({
        where: { userId: user.id },
        select: { id: true },
      })
      if (agency) {
        agencyId = agency.id
      }
    }

    const newPayload = buildJwtPayload(user, agencyId)
    const accessToken = generateAccessToken(newPayload)

    return { accessToken }
  },

  /**
   * Clear the stored refresh token, effectively ending the session.
   */
  async logout(userId: number): Promise<void> {
    await prisma.user.update({
      where: { id: userId },
      data: { refreshToken: null },
    })
  },

  /**
   * Return the authenticated user's profile including their agency (if any).
   */
  async getMe(userId: number): Promise<SanitizedUserWithAgency> {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: { agency: true },
    }) as (UserRecord & { agency: AgencyRecord | null }) | null

    if (!user) {
      throw new AuthError('User not found', 404)
    }

    return sanitizeUserWithAgency(user)
  },
}

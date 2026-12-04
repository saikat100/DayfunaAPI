import { z } from 'zod'

export const registerDeviceSchema = z.object({
  token: z.string().trim().min(10, 'Device token is required').max(512, 'Device token is too long'),
  platform: z.enum(['IOS', 'ANDROID']),
})

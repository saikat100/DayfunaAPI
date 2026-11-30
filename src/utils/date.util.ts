const DAY_MS = 24 * 60 * 60 * 1000

/** Parse a `YYYY-MM-DD` string into a UTC-midnight Date. */
export const parseDateOnly = (value: string): Date => new Date(`${value}T00:00:00.000Z`)

/** Format a Date as `YYYY-MM-DD` (UTC). */
export const formatDateOnly = (d: Date): string => d.toISOString().slice(0, 10)

/** Today at UTC midnight. */
export const todayUtc = (): Date => parseDateOnly(formatDateOnly(new Date()))

export const addDays = (d: Date, days: number): Date => new Date(d.getTime() + days * DAY_MS)

/** Whole days between two UTC-midnight dates (b - a). */
export const diffDays = (a: Date, b: Date): number => Math.round((b.getTime() - a.getTime()) / DAY_MS)

export const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/

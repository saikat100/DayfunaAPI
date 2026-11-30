/**
 * Dayfuna seed — stays & travel (Airbnb-style) service categories.
 * Idempotent and additive: upserts by slug, never deletes or deactivates anything.
 * Run with `npm run prisma:seed`.
 */
import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

const categories = [
  { name: 'Apartment Rental', slug: 'apartment-rental', icon: 'Home', description: 'Furnished and unfurnished apartments for short and long stays.' },
  { name: 'House Rental', slug: 'house-rental', icon: 'House', description: 'Entire houses and villas for families and groups.' },
  { name: 'Hotel Booking', slug: 'hotel-booking', icon: 'Hotel', description: 'Hotel rooms and suites from verified properties.' },
  { name: 'Travel Packages', slug: 'travel-packages', icon: 'Plane', description: 'Curated trips and holiday packages with stays included.' },
]

async function main() {
  for (const c of categories) {
    await prisma.serviceCategory.upsert({
      where: { slug: c.slug },
      update: { name: c.name, icon: c.icon, description: c.description },
      create: c,
    })
  }
  console.log(`Seeded ${categories.length} categories`)
}

main()
  .catch((e) => { console.error(e); process.exit(1) })
  .finally(() => prisma.$disconnect())

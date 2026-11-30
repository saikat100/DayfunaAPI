# DayfunaBackend — Context

REST API for **Dayfuna**, an Airbnb-style marketplace for stays and travel in Bangladesh, where guests (USER) book listings offered by verified hosts and agencies (AGENCY), managed by platform admins (ADMIN).

This is one of three separate repos (each with its own git):

| Folder | What | Remote |
|---|---|---|
| `DayfunaBackend` (this) | Express + Prisma + MySQL API | `saikat100/DayfunaAPI` |
| `DayfunaFrontend` | React + Vite web app | `saikat100/Dayfuna-new` |
| `DayfunaMobileApp` | React Native app | — |

Both clients consume this API. Production: `https://dayfuna.com/api/v1`.

## Business

**Dayfuna** is an **Airbnb-style marketplace for stays and travel**: guests (USER) book apartments, houses, hotels and travel packages from verified hosts/agencies (AGENCY); admins (ADMIN) run the platform. Domain: dayfuna.com.

Target service categories (seeded in `DayfunaBackend/prisma/seed.ts`):

1. Apartment Rental
2. House Rental
3. Hotel Booking
4. Travel Packages

Sister business: **GlobeAdmit** (study-abroad services: visa, university application, legal, translation, immigration, health insurance). It is a separate set of repos (`GlobeAdmit*`) with its own database. None of that belongs in Dayfuna.

> Status: the stay model is implemented (migration `add_stay_model`): services carry property type, location, capacity, amenities, stay rules and cancellation policy; bookings carry check-in/out dates, guests, nights and a price breakdown; hosts can block dates. Existing non-stay services keep working unchanged (all new columns are nullable or defaulted). The local `dayfunaDB` can be filled with a large demo dataset via `npm run seed:demo -- --yes` (see "Demo data" below).

## Stack

Node.js, Express 5, TypeScript 6 (CommonJS output to `dist/`), Prisma 5 + MySQL, Zod validation, JWT (access + refresh) with bcryptjs, Multer + ImgBB for uploads, Nodemailer (SMTP), Helmet / CORS / express-rate-limit / xss, Winston + Morgan logging.

## Commands

| Command | Purpose |
|---|---|
| `npm run dev` | ts-node-dev with hot reload (`src/index.ts`) |
| `npm run build` / `npm start` | Compile to `dist/` / run compiled server |
| `npm run prisma:generate` | Generate Prisma client |
| `npm run prisma:migrate` | Create + apply migration (dev, interactive) |
| `npm run prisma:migrate:deploy` | Apply migrations non-interactively (prod/CI) |
| `npm run prisma:studio` | DB GUI |
| `npm run prisma:seed` | Idempotent upsert of the 4 categories (`prisma/seed.ts`, committed) |
| `npm run seed:demo -- --yes` | LOCAL ONLY: wipes every table and loads large demo data (`prisma/seed.demo.ts`; refuses non-local hosts) |

There is no test suite and no lint script. Dead-code policy: run `npx tsc --noEmit --noUnusedLocals --noUnusedParameters` and `npx -y knip`, then verify each finding by grep before deleting (never remove route-backing controllers/services, Prisma files or seeds).

## Layout

```
prisma/
  schema.prisma          # source of truth for the data model
  migrations/            # init, add_password_reset, add_stay_model
src/
  index.ts               # server bootstrap
  app.ts                 # Express app: helmet, cors, body parsers, sanitize, morgan, rate limit, /api/health, /api/v1 router, 404, error handler
  config/                # env.ts (typed config, requires JWT_SECRET + DATABASE_URL), database.ts (Prisma client)
  routes/                # one *.routes.ts per resource, wired in routes/index.ts
  controllers/           # HTTP handlers (thin)
  services/              # business logic + Prisma queries
  validators/            # Zod schemas (agency, auth, blog, booking, category, payment, review, service)
  middleware/            # auth, role, validate, rateLimiter, sanitize, upload, error, notFound
  utils/                 # jwt, hash, mailer, logger, pagination, response, slug, upload, booking (booking number)
  types/                 # shared types, express.d.ts (req.user augmentation)
logs/                    # winston output (combined.log, error.log)
```

Request flow: `route → (authenticateToken → requireRole → validate(zod)) → controller → service → Prisma`.

## Roles & auth

- Roles: `USER`, `AGENCY`, `ADMIN`.
- Login/register return `accessToken` + `refreshToken`. Access token is short-lived (default 15m), refresh default 7d; refresh token is stored on the user row (`User.refreshToken`).
- `authenticateToken` guards protected routes; `requireRole(...)` restricts by role.
- Password reset: `forgot-password` emails a link built from `CLIENT_URL`; token stored in `passwordResetToken` / `passwordResetExpires`. If SMTP is not configured the link is logged to the console.
- The auth middleware returns **403** for a bad/expired bearer token on the common path, while the global error handler returns **401** for JWT errors elsewhere. Clients treat both as "try refresh".

## API (all under `/api/v1`)

Health check: `GET /api/health`.

| Base | Notes |
|---|---|
| `/auth` | register, login, refresh, logout, me, forgot-password, reset-password (auth endpoints rate-limited) |
| `/users` | own profile and dashboard |
| `/agencies` | public list + `/:slug`; AGENCY: `/dashboard`, `/bookings`, `PUT /:id`; ADMIN: `POST /:id/verify` (`/dashboard` and `/bookings` are declared before `/:slug` on purpose) |
| `/services` | public list/detail, agency CRUD, admin featured/active toggles. List filters: `categoryId`, `agencyId`, `search` (title/city/area), `city`, `area`, `propertyType`, `minGuests`, `bedrooms`, `amenities` (comma list, all must match), `minPrice`, `maxPrice`, `isFeatured`, `checkIn`+`checkOut` (excludes services with a booking/block in that range), `sortBy` (`price`/`rating`/`createdAt`). `GET /:id/availability?from=&to=` (public) returns `unavailable` ranges; AGENCY owner: `GET/POST /:id/blocks`, `DELETE /:id/blocks/:blockId` |
| `/categories` | public list/detail, admin CRUD |
| `/bookings` | USER creates (stay rules below); list is role-scoped (own / agency's / all); `PATCH /:id/status` |
| `/payments` | USER: `GET /my`, `POST /bookings/:bookingId`; all roles: `GET /bookings/:bookingId` |
| `/reviews` | public list per service/agency, create, agency reply |
| `/notifications` | own notifications, unread count, mark read |
| `/chats` | `GET /my` (USER), `GET /agency` (AGENCY), `POST /booking/:bookingId`, `GET/POST /:chatId/messages`, `PATCH /:chatId/read` |
| `/documents` | `POST/GET /booking/:bookingId`, `DELETE /:id` (multipart field `document`, 10 MB; PDF/DOC/DOCX/PNG/JPEG) |
| `/blogs`, `/banners` | public read, admin CRUD |
| `/uploads` | `POST /` authenticated image upload (field `image`, 5 MB; JPEG/PNG/WebP/GIF) → ImgBB |
| `/admin` | ADMIN only: `dashboard`, `users`, `users/:id/status`, `agencies`, `services`, `bookings`, `commissions` |

Note: comments inside route files say `/api/auth`, `/api/chat` etc.; the real mount prefix is `/api/v1` and chat is `/chats` (plural).

## Data model (Prisma, MySQL)

Tables: `service_blocks` (host-blocked date ranges), `users`, `agencies` (1:1 with an AGENCY user), `service_categories`, `services`, `bookings`, `payments` (1:1 booking), `booking_documents`, `chats` (1:1 booking) + `messages`, `reviews` (1:1 booking), `notifications`, `support_tickets` + `ticket_replies`, `blogs`, `banners`, `commissions` (1:1 booking), `settings` (key/value).

Key enums:
- `BookingStatus`: PENDING, CONFIRMED, IN_PROGRESS, COMPLETED, CANCELLED, REFUNDED
- `BookingPriority`: LOW, NORMAL, HIGH, URGENT
- `PaymentMethod`: CARD, BANK_TRANSFER, CASH, ONLINE · `PaymentStatus`: PENDING, COMPLETED, FAILED, REFUNDED
- `PriceType`: FIXED, HOURLY, CUSTOM, PER_NIGHT, PER_PERSON · `PropertyType`: APARTMENT, HOUSE, HOTEL_ROOM, TRAVEL_PACKAGE · `CancellationPolicy`: FLEXIBLE, MODERATE, STRICT
- `BlogStatus`: DRAFT, PUBLISHED, ARCHIVED · `BannerPosition`: HOME_HERO, HOME_MID, SERVICES_TOP
- `CommissionStatus`: PENDING, PAID

Conventions: integer autoincrement ids; `slug` on agencies/services/categories/blogs; soft delete via `deletedAt` on users, agencies, services, blogs; denormalized counters (`rating`, `totalReviews`, `totalBookings`) on agencies and services; bookings get a unique `bookingNumber`.

## Stay model

- `Service` stay fields (all nullable/defaulted): `propertyType`, `address`, `city`, `area`, `country` (default Bangladesh), `latitude`, `longitude`, `maxGuests`, `bedrooms`, `beds`, `bathrooms`, `amenities` (JSON array of string keys, e.g. `wifi`, `ac`, `kitchen`, `parking`, `generator`, `lift`, `balcony`, `pool`, `breakfast`), `checkInTime`/`checkOutTime` (`"HH:mm"`), `minNights` (default 1), `maxNights`, `cleaningFee` (default 0), `houseRules`, `cancellationPolicy` (default MODERATE). Indexes on `city` and `propertyType`. An individual host is an AGENCY whose agency name is their own name (no extra role).
- `Booking` stay fields: `checkIn`, `checkOut` (DATE, checkOut is the exclusive departure day), `guests`, `nights`, `nightlyRate`, `cleaningFee`. They are returned wherever bookings are returned.
- `ServiceBlock` (`service_blocks`): `serviceId`, `startDate`, `endDate` (inclusive nights), `reason`.
- `POST /bookings` for APARTMENT / HOUSE / HOTEL_ROOM requires `checkIn`, `checkOut`, `guests` (`YYYY-MM-DD`). Rules: checkIn >= today (UTC), checkOut > checkIn, nights between `minNights` and `maxNights`, guests <= `maxGuests`. `totalAmount = nights x price + cleaningFee`. The overlap check runs inside a transaction that locks the service row; overlap with a PENDING/CONFIRMED/IN_PROGRESS booking or a block returns 409. A guest may check in on another guest's checkout day. TRAVEL_PACKAGE and legacy services behave as before (`guests` optional; PER_PERSON price x guests when guests is sent).
- Host block creation returns 409 if the range overlaps an active booking.

## Demo data (local only)

`prisma/seed.demo.ts` is gitignored. `npm run seed:demo -- --yes` truncates every table (not `_prisma_migrations`) in the database from `DATABASE_URL` and re-inserts a deterministic, Bangladesh-centred dataset (~45 hosts/agencies, ~220 services, ~370 users, ~950 bookings with payments/commissions/reviews, chats, notifications, tickets, blogs, banners). All demo accounts share one password documented in the header of that file. It refuses non-local hosts unless `--allow-remote` is passed. `prisma/seed.ts` remains the small committed, idempotent category seed.

## Environment

Copy `.env.example` → `.env`. Variables: `PORT` (default 5000; local dev uses 8000), `NODE_ENV`, `DATABASE_URL`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `JWT_REFRESH_SECRET`, `JWT_REFRESH_EXPIRES_IN`, `IMAGEBB_API_KEY` (uploads fall back to placeholders when empty), `CLIENT_URL` (CORS origin + reset-link base), `BCRYPT_ROUNDS` (12), `EMAIL_HOST/PORT/USER/PASSWORD/FROM`.

`.env` and `.env.production` hold real secrets — never commit or paste them.
CORS allows only `CLIENT_URL` (single origin) with credentials. In production `trust proxy` is set to 1.

## Deployment

Push to `main` → `.github/workflows/deploy.yml` SSHes to the server and runs `/root/deploy-backend.sh` (should run `prisma:migrate:deploy` before restart). Secrets: `SSH_HOST`, `SSH_USER`, `SSH_PRIVATE_KEY`.

## Gotchas

- Frontend/mobile type unions are wider than the Prisma enums in places (e.g. frontend has `REJECTED`, `PAID`, `MOBILE_BANKING`); the DB only accepts the values above.
- Databases that predate migrations need `npx prisma migrate resolve --applied <migration>` once.
- Git identity for commits/pushes is `saikat100` — no Claude attribution.

## Brand & copy guide

**What Dayfuna is.** Dayfuna (dayfuna.com) is an Airbnb-style marketplace for stays and travel in Bangladesh. Guests book apartments, houses, hotel rooms and travel packages from verified hosts and agencies; admins run the platform.

- Tagline: "Stays and trips, booked with verified hosts."
- Web hero heading: "Find your next stay or trip"
- Meta description: "Book apartments, houses, hotels and travel packages from verified hosts and agencies in Bangladesh."
- Tone: plain, warm, specific. Sentence case. Errors name the problem and the recovery ("These dates are no longer available. Choose different dates"). No invented claims, statistics or awards.

| Use this | Never use that (in user-facing copy) |
|---|---|
| listing | service (internal API/DB name `service` stays) |
| host (individual hosts are an AGENCY with their own name) | agency/vendor in guest-facing text |
| guest | client, customer, student, applicant |
| stay, trip, booking request | application, case, consultation |
| check-in / check-out, per night | scheduled date, hourly |
| Study-abroad words (visa, university, admission, legal support, translation, immigration, insurance, SOP, scholarship, IELTS) | belong to GlobeAdmit only |

Categories (seeded): Apartment Rental, House Rental, Hotel Booking, Travel Packages.

Roles in UI: USER = Guest, AGENCY = Host/Agency, ADMIN = Admin.

Exists: date-range booking with availability, guest count, nightly price plus cleaning fee, amenities, house rules, cancellation policy, host-blocked dates, host confirms each request, reviews, per-booking chat, documents, notifications.
Does not exist: instant book, online payment gateway, map tiles, automated refunds. Never promise these in copy.

Where copy lives: `src/utils/mailer.util.ts` (reset email), `prisma/seed.ts` (category names/descriptions), `src/services/*.ts` and `src/controllers/*.ts` (error messages that reach users), `src/validators/*.ts` (validation messages), README.md.


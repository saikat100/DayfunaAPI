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
  migrations/            # init, add_password_reset, add_stay_model, add_device_tokens, add_reports_and_blocks
src/
  index.ts               # server bootstrap
  app.ts                 # Express app: helmet, cors, body parsers, sanitize, morgan, rate limit, /api/health, /api/v1 router, 404, error handler
  config/                # env.ts (typed config, requires JWT_SECRET + DATABASE_URL), database.ts (Prisma client)
  routes/                # one *.routes.ts per resource, wired in routes/index.ts
  controllers/           # HTTP handlers (thin)
  services/              # business logic + Prisma queries
  validators/            # Zod schemas (agency, auth, blog, booking, category, device, payment, review, service, user)
  middleware/            # auth, role, validate, rateLimiter, sanitize, upload, error, notFound
  utils/                 # jwt, hash, mailer, logger, pagination, response, slug, upload, booking (booking number)
  types/                 # shared types, express.d.ts (req.user augmentation)
logs/                    # winston output (combined.log, error.log)
```

Request flow: `route → (authenticateToken → requireRole → validate(zod)) → controller → service → Prisma`.

## Roles & auth

- Roles: `USER`, `AGENCY`, `ADMIN`.
- Login/register return `accessToken` + `refreshToken`. Access token is short-lived (default 15m), refresh default 7d; refresh token is stored on the user row (`User.refreshToken`).
- `authenticateToken` guards protected routes. It verifies the JWT and then checks the user row (one small query per request): a deleted or deactivated account gets **403** `This account is no longer available`. `requireRole(...)` restricts by role.
- Password reset: `forgot-password` emails a link built from `CLIENT_URL`; token stored in `passwordResetToken` / `passwordResetExpires`. If SMTP is not configured the link is logged to the console.
- The auth middleware returns **403** for a bad/expired bearer token on the common path, while the global error handler returns **401** for JWT errors elsewhere. Clients treat both as "try refresh".

## API (all under `/api/v1`)

Health check: `GET /api/health`.

| Base | Notes |
|---|---|
| `/auth` | register (AGENCY signups accept optional `agencyName`, default = `name`), login, refresh, logout (optional body `{ deviceToken }` also removes that push token), me, forgot-password, reset-password (auth endpoints rate-limited) |
| `/reports` | `POST /` (auth) report a MESSAGE / REVIEW / USER / SERVICE: body `{ targetType, targetId, reason: SPAM|HARASSMENT|INAPPROPRIATE|SCAM|OTHER, details? <=1000 }` -> 201 `{ id, targetType, targetId, reason, details, status: 'OPEN', createdAt }` |
| `/users` | own profile (`PUT /profile` accepts `name`, `phone`, `avatar` https URL),  dashboard, and `DELETE /me` account deletion (see "Mobile app support"); `POST /:id/block`, `DELETE /:id/block`, `GET /blocked` (see "Moderation") |
| `/agencies` | public list + `/:slug`; AGENCY: `/dashboard` (also `monthlyRevenue`, `currentMonth`), `/bookings`, `PUT /:id`; ADMIN: `POST /:id/verify` (`/dashboard` and `/bookings` are declared before `/:slug` on purpose) |
| `/services` | public list/detail, agency CRUD (create/update accept `thumbnail` URL and `gallery` URL array), admin featured/active toggles. `GET /cities` (public) returns `[{ city, count, cover }]`; `GET /mine?status=active|inactive|all&page&limit` (AGENCY) lists own listings incl. paused; `PATCH /:id/active` is ADMIN (toggle any) or AGENCY owner (own only, optional body `{ isActive }`, else toggles). `/cities` and `/mine` are declared before `/:id`. List filters: `categoryId`, `agencyId`, `search` (title/city/area), `city`, `area`, `propertyType`, `minGuests`, `bedrooms`, `amenities` (comma list, all must match), `minPrice`, `maxPrice`, `isFeatured`, `checkIn`+`checkOut` (excludes services with a booking/block in that range), `sortBy` (`price`/`rating`/`createdAt`). `GET /:id/availability?from=&to=` (public) returns `unavailable` ranges; AGENCY owner: `GET/POST /:id/blocks`, `DELETE /:id/blocks/:blockId` |
| `/categories` | public list/detail, admin CRUD |
| `/bookings` | USER creates (stay rules below); list is role-scoped (own / agency's / all); `PATCH /:id/status` |
| `/payments` | USER: `GET /my`, `POST /bookings/:bookingId`; all roles: `GET /bookings/:bookingId` |
| `/reviews` | public list per service/agency, create, agency reply |
| `/notifications` | own notifications, unread count, mark read / read-all; `POST /devices` (register push token), `DELETE /devices/:token` |
| `/chats` | `GET /my` (USER), `GET /agency` (AGENCY; rows carry guest `user {id,name,avatar}`); both lists carry per-chat `unreadCount`, `POST /booking/:bookingId`, `GET/POST /:chatId/messages`, `PATCH /:chatId/read` |
| `/documents` | `POST/GET /booking/:bookingId`, `DELETE /:id` (multipart field `document`, 10 MB; PDF/DOC/DOCX/PNG/JPEG) |
| `/blogs`, `/banners` | public read, admin CRUD |
| `/uploads` | `POST /` authenticated image upload (field `image`, 5 MB; JPEG/PNG/WebP/GIF) → ImgBB |
| `/admin` | ADMIN only: `dashboard` (also `openReports`), `reports` (GET `?status=&targetType=&page=&limit=`; PATCH `/:id` body `{ status?, adminNote? }`), `users`, `users/:id/status`, `agencies`, `services`, `bookings`, `commissions` |

Note: comments inside route files say `/api/auth`, `/api/chat` etc.; the real mount prefix is `/api/v1` and chat is `/chats` (plural).

## Data model (Prisma, MySQL)

Tables: `reports` (UGC reports), `user_blocks` (unique blocker/blocked pair), `device_tokens` (push tokens per user, `token` unique), `service_blocks` (host-blocked date ranges), `users`, `agencies` (1:1 with an AGENCY user), `service_categories`, `services`, `bookings`, `payments` (1:1 booking), `booking_documents`, `chats` (1:1 booking) + `messages`, `reviews` (1:1 booking), `notifications`, `support_tickets` + `ticket_replies`, `blogs`, `banners`, `commissions` (1:1 booking), `settings` (key/value).

Key enums:
- `BookingStatus`: PENDING, CONFIRMED, IN_PROGRESS, COMPLETED, CANCELLED, REFUNDED
- `BookingPriority`: LOW, NORMAL, HIGH, URGENT
- `PaymentMethod`: CARD, BANK_TRANSFER, CASH, ONLINE · `PaymentStatus`: PENDING, COMPLETED, FAILED, REFUNDED
- `PriceType`: FIXED, HOURLY, CUSTOM, PER_NIGHT, PER_PERSON · `PropertyType`: APARTMENT, HOUSE, HOTEL_ROOM, TRAVEL_PACKAGE · `CancellationPolicy`: FLEXIBLE, MODERATE, STRICT
- `BlogStatus`: DRAFT, PUBLISHED, ARCHIVED · `BannerPosition`: HOME_HERO, HOME_MID, SERVICES_TOP
- `CommissionStatus`: PENDING, PAID
- `DevicePlatform`: IOS, ANDROID
- `ReportTargetType`: MESSAGE, REVIEW, USER, SERVICE · `ReportReason`: SPAM, HARASSMENT, INAPPROPRIATE, SCAM, OTHER · `ReportStatus`: OPEN, REVIEWED, ACTIONED, DISMISSED

Conventions: integer autoincrement ids; `slug` on agencies/services/categories/blogs; soft delete via `deletedAt` on users, agencies, services, blogs; denormalized counters (`rating`, `totalReviews`, `totalBookings`) on agencies and services; bookings get a unique `bookingNumber`.

## Stay model

- `Service` stay fields (all nullable/defaulted): `propertyType`, `address`, `city`, `area`, `country` (default Bangladesh), `latitude`, `longitude`, `maxGuests`, `bedrooms`, `beds`, `bathrooms`, `amenities` (JSON array of string keys, e.g. `wifi`, `ac`, `kitchen`, `parking`, `generator`, `lift`, `balcony`, `pool`, `breakfast`), `checkInTime`/`checkOutTime` (`"HH:mm"`), `minNights` (default 1), `maxNights`, `cleaningFee` (default 0), `houseRules`, `cancellationPolicy` (default MODERATE). Indexes on `city` and `propertyType`. An individual host is an AGENCY whose agency name is their own name (no extra role).
- `Booking` stay fields: `checkIn`, `checkOut` (DATE, checkOut is the exclusive departure day), `guests`, `nights`, `nightlyRate`, `cleaningFee`. They are returned wherever bookings are returned.
- `ServiceBlock` (`service_blocks`): `serviceId`, `startDate`, `endDate` (inclusive nights), `reason`.
- `POST /bookings` for APARTMENT / HOUSE / HOTEL_ROOM requires `checkIn`, `checkOut`, `guests` (`YYYY-MM-DD`). Rules: checkIn >= today (UTC), checkOut > checkIn, nights between `minNights` and `maxNights`, guests <= `maxGuests`. `totalAmount = nights x price + cleaningFee`. The overlap check runs inside a transaction that locks the service row; overlap with a PENDING/CONFIRMED/IN_PROGRESS booking or a block returns 409. A guest may check in on another guest's checkout day. TRAVEL_PACKAGE and legacy services behave as before (`guests` optional; PER_PERSON price x guests when guests is sent).
- Host block creation returns 409 if the range overlaps an active booking.

## Mobile app support

- **Account deletion** (`DELETE /users/me`, body `{ password }`; required by App Store / Play). Wrong password: 422 with a `password` field error (not 401, so clients do not treat it as an expired session). 409 if the user has PENDING/CONFIRMED/IN_PROGRESS bookings whose `checkOut` is null or not past; AGENCY users are also blocked by active bookings on their services. On success the user is soft-deleted and anonymised (`name` "Deleted user", unique placeholder `deleted-<id>-<hex>@deleted.dayfuna.invalid` email, unusable password, phone/avatar/tokens cleared, `isActive` false, `deletedAt` set, device tokens removed). Bookings, payments, reviews and messages are kept. The user's `booking_documents` rows (fileUrl pointers) and `user_blocks` rows (either side) are deleted; see "Account deletion: removed vs retained". AGENCY: the agency is soft-deleted and anonymised ("Deleted host", contact/license fields cleared) and its services get `isActive=false` + `deletedAt`. Deleted users cannot log in or refresh, and `authenticateToken` rejects their tokens. `email` is `@unique` and the row keeps its (placeholder) email, so the original address can be registered again. Login, refresh, `/auth/me`, `/users/profile` and the public/admin list queries already exclude `deletedAt` users, agencies and services.
- **Push readiness (no provider yet)**: `POST /notifications/devices` upserts `{ token, platform: IOS|ANDROID }` for the caller (a token moves to whichever user registered it last); `DELETE /notifications/devices/:token` removes only the caller's own token and is idempotent. Nothing sends pushes yet.
- Booking list and detail also return `review` (`{ id, rating, comment, createdAt }` or null) and `chat` (`{ id }` or null) so the app can show "Rate your stay" / "Open chat" without extra calls.
- Native clients send no `Origin` header, so CORS (single `CLIENT_URL` origin) does not block them.
- **Rate limits (production)**: general limiter 600 requests / 15 min per IP (`RATE_LIMIT_GENERAL_MAX`), because mobile users share carrier-NAT IPs. `authLimiter` (login, forgot-password, reset-password) allows 30 / 15 min keyed by IP + lowercase email (reset: IP + hash of the token), so each account stays strictly limited while unrelated users on one IP do not block each other (`RATE_LIMIT_AUTH_MAX`). Register has no account yet, so it has its own per-IP limiter, 30 / 15 min (`RATE_LIMIT_REGISTER_MAX`). All skipped in development.
- **Listing photos**: `thumbnail` (VarChar 500) and `gallery` (JSON array of URLs, max 30) are accepted on service create/update (URL-validated; `gallery: []`/null clears) and returned by public list/detail. Upload files first via `POST /uploads`.
- **Pausing listings**: public endpoints hide inactive listings. The owner sees them via `GET /services/mine` (each row carries `deactivatedByAdmin`), can edit them, and can pause/resume with `PATCH /services/:id/active`. `Service.deactivatedByAdmin` (nullable Boolean, default false) is set true when an ADMIN pauses via `PATCH /services/:id/active` and false when the admin re-activates. While true, a host trying to activate it (via `/active` or `PATCH /services/:id` with `isActive: true`) gets 403 `This listing was paused by Dayfuna. Contact support.`
- **Host dashboard** (`GET /agencies/dashboard`, old fields kept): `monthlyRevenue: [{ month 'YYYY-MM', revenue, bookings }]` (last 6 UTC months, oldest first) and `currentMonth: { month, revenue, bookings, occupiedNights, occupancyPercent }`. Counts CONFIRMED/IN_PROGRESS/COMPLETED bookings by `checkIn` month (`createdAt` month when checkIn is null), summing `totalAmount` (booked, not paid). Occupancy = booked nights in the month / (active APARTMENT/HOUSE/HOTEL_ROOM listings x days in month), capped at 100.
- **Booking payload**: `service` also includes `cancellationPolicy` (list and detail; `checkInTime`/`checkOutTime` were already there). Guests (USER) no longer receive `commission` on booking detail (the web never reads it); hosts and admins still do.
- **COMPLETED rule**: a stay (booking with `checkIn`) cannot be set to COMPLETED before its check-in day (UTC): 422. Bookings without `checkIn` are unchanged.
- `GET /services/:id/availability` returns the standard 422 `{ errors: [{ field, message }] }` on a bad `from`/`to` (was 400 with raw zod issues; neither client parsed it). Range errors (`to` before `from`, too large) still return 400.
- Upload errors (wrong type, too large) return 400 / 413 instead of 500.

## Account deletion: removed vs retained

- Removed: profile data (name -> "Deleted user", email -> placeholder, phone, avatar, password, tokens), device tokens, the user's uploaded `booking_documents` rows (so the stored `fileUrl` pointers are gone; the files themselves live on ImgBB, which this API cannot recall, so they remain reachable to anyone who already has the URL), and all `user_blocks` involving the user. AGENCY: agency profile anonymised and listings soft-deleted + deactivated.
- Retained (accounting / other party's records): bookings, payments, commissions, reviews and chat messages. Messages keep their content and show the sender as "Deleted user"; there is no separate "retained for other party" flag. Open `reports` filed by or about the user stay for moderators.
- Documents uploaded by the other party on the same booking are not touched.

## Moderation (App Store Guideline 1.2)

- **Report**: `POST /reports` (any authenticated role). Validates the target: MESSAGE must be in a chat the reporter belongs to (guest or host owner; admin allowed) else 403, missing -> 404; REVIEW must be published; SERVICE must be active; USER must exist. Own content/self -> 422. A second OPEN report by the same reporter on the same target -> 409; after a moderator closes it, the user may report again.
- **Block**: `POST /users/:id/block` (idempotent, returns `{ blocked: true, user: { id, name, avatar } }`), `DELETE /users/:id/block` (idempotent, `{ blocked: false }`), `GET /users/blocked` (`[{ id, name, avatar, blockedAt }]`). Cannot block yourself (422) or an ADMIN (422). Effects (chat only; bookings, payments and availability are untouched): either party posting in their shared chat gets 403 (`You can't message this user` if they were blocked, `You blocked this user. Unblock them to send messages.` if they did the blocking); the blocker's `GET /chats/my` / `/chats/agency` omit chats with the blocked user, and `GET /chats/:id/messages` omits messages written by blocked users. The blocked person's own lists are unchanged (no leak). Chat endpoints now also require the caller to be a chat participant (or ADMIN): 403 `You do not have access to this chat` (previously any logged-in user could read any chat by id).
- **Reviews**: review list routes are public with no optional-auth, so blocked users' reviews are NOT hidden from the blocker (needs an optional-auth middleware first). Users can still report a review.
- **Admin process**: `GET /admin/reports?status=OPEN` lists the queue (reporter summary plus `target` summary: message content/sender, review rating/comment/author, user role/isActive, service title/active; `target` is null if the content was deleted). `GET /admin/dashboard` returns `openReports`. Review the target, then `PATCH /admin/reports/:id` with `{ status: REVIEWED|ACTIONED|DISMISSED, adminNote }`. Actions are manual and not automated: for a USER target deactivate the account with `PATCH /admin/users/:id/status { isActive: false }` (blocks login and every token immediately); for a SERVICE target pause it with `PATCH /services/:id/active` (host cannot resume it). Support SLA suggestion for the store review: act on reports within 24 hours.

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


# Progress

## M1
- Added `server/src/db/migrations/001_init.sql`, `migrate.ts`, `seed.ts`, `db.test.ts`, `server/src/types.ts`, and `server/src/test/helpers.ts`.
- Updated the server npm scripts, environment validation, and Vitest configuration for serial test files.
- `npm run migrate`, `npm run seed`, and `npm run build` passed. Two consecutive `npm test` runs each passed all 6 tests.
- The client types copy is deferred to M8.

## M2
- Added `server/src/errors.ts`, `server/src/middleware/{authenticate,requireRole,errorHandler}.ts`, and `server/src/modules/auth/{routes,service,repository,schema,auth.test}.ts`.
- Updated `server/src/app.ts` and `server/src/test/helpers.ts` for auth routing, error handling, and seeded logins.
- `npm test` passed all 25 tests. The server build and strict type check of the auth tests also passed.

## M3
- Added `server/src/modules/users/{routes,service,repository,schema,users.test}.ts` for gym users and trainer assignment.
- Mounted the users router in `server/src/app.ts`.
- `npm test` passed all 34 tests. The server build and strict type check of the users tests also passed.

## M4
- Added `server/src/modules/memberships/{routes,service,repository,schema,memberships.test}.ts` and `server/src/modules/payments/{routes,service,repository,schema,payments.test}.ts`.
- Mounted both routers in `server/src/app.ts`. Membership patches check the resulting dates while holding a row lock, and payments are scoped to the parent membership.
- `npm test` passed all 47 tests. The server build and strict type check of the new tests also passed.

## M5
- Added `server/src/modules/classes/{routes,service,repository,schema,classes.test}.ts` and `server/src/modules/bookings/{routes,service,repository,schema,bookings.test}.ts`.
- Mounted both routers in `server/src/app.ts`. Booking, cancellation, and capacity changes share the class row lock.
- `npm test` passed all 65 tests using a disposable PostgreSQL instance and temporary files on D: because C: was full. The server build and strict type check of the new tests passed.

## M6
- Added `server/src/modules/exercises/`, `server/src/modules/plans/`, and `server/src/modules/logs/`, each with routes, service, repository, schema, and tests. Mounted all three routers in `server/src/app.ts`.
- Plan revisions serialize on the member row, retain prior versions, and return exercise names. The logs date range accepts ISO timestamps or whole UTC dates.
- `npm test` passed all 75 tests against disposable PostgreSQL on D:. The server build and strict type check of the new tests also passed.

## M8
- Added shared client types, a typed client for all 25 contract endpoints, and authentication with localStorage and 401 session cleanup.
- Added the sign-in page, role guards, responsive admin, trainer, and member layouts, and placeholder pages.
- `npm run build` passed. Chrome verified that `admin.a`, `trainer.a`, and `member1.a` land on `/admin`, `/trainer`, and `/member` respectively. Cross-role redirects and platform admin sign-out also passed.

## M9a
- Added the Members, Memberships, and Classes pages under `client/src/pages/admin/` and mounted them on the existing admin routes.
- Implemented user creation and trainer assignment, membership edits and payments, and class creation, capacity and status edits, booking counts, and rosters. The pages use the typed M8 API client and show errors inline.
- `npm run build` passed. A Chrome walkthrough as `admin.a` at a 375px viewport verified all three workflows against a disposable seeded database.

## M9b
- Added the trainer's My Members and Member Detail pages under `client/src/pages/trainer/` and mounted them in `client/src/App.tsx`.
- Added plan creation with editable exercise rows and catalog additions, version history newest first with the current version marked, and member workout logs.
- `npm run build` passed. In Chrome at a 375px viewport, `trainer.a` created versions 1 and 2 against a disposable seeded database. Both remained visible after reload, with version 2 marked current.

## M9c
- Added member pages under `client/src/pages/member/` and mounted them in `client/src/App.tsx`.
- Added membership status and dates, the current plan, workout logging and history, and class booking and cancellation with plain-language eligibility errors.
- `npm run build` passed. In separate Chrome sessions at a 390px viewport against a disposable seeded database, `member1.a` was confirmed for Spin Capacity-1 and `member2.a` was waitlisted. After `member1.a` cancelled, `member2.a` showed confirmed on refresh. All three eligibility messages were verified.

## M10
- Added `server/src/test/concurrency.ts`, `concurrency.test.ts`, `runConcurrency.ts`, and `isolation.test.ts`. Wired the concurrency npm script to the test-only runner.
- The 51-case isolation matrix checks foreign resource IDs, token-scoped endpoints, and response leaks. All five rounds of simultaneous booking produced one confirmed and four waitlisted.
- On disposable PostgreSQL on D:, `npm test` passed all 127 tests and `npm run concurrency` printed `confirmed 1, waitlisted 4`. The build and strict type check passed.

## Demo deployment verification
- Restored missing platform-specific optional dependencies in `server/package-lock.json`. Clean installs and production builds passed for client and API.
- On disposable PostgreSQL 17, the compiled migration succeeded twice. Demo-only seeding, role logins, `/health`, CORS, and a direct SPA route passed.
- All 127 tests passed. `npm run concurrency` reported `confirmed 1, waitlisted 4`.
- Hosted deployment is pending access to the hosting account.

## Hosted demo deployment
- Deployed commit `ff18c54` to Render as a static site and a Node web service, backed by a dedicated Frankfurt PostgreSQL database.
- Verified https://gymbridge-demo.onrender.com, the API `/health` response, all three demo role logins, and reloading `/member/classes` with seeded class data.
- Seeded the empty demo database once and removed the seed step from the API start command. Redeploys run migrations and start the API.
- The existing GitHub commit deployed with `npm install --include=dev` for the API. The lockfile repair remains local.

## Member registration
- Added the sign-in link, public member registration form, and gym-admin invitation flow. Invitations bind a member email and gym for 24 hours.
- Client and API builds passed. The registration tests type-check. Local service checks passed for signing, expiry, tenant scoping, validation, hashing, and route wiring with a mocked database query.
- PostgreSQL integration tests and cloud deploy remain pending because this session blocks local database connections and GitHub network access.

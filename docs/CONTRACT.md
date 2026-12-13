# GymBridge CONTRACT (single source of truth)

## 1. Stack and conventions
Server: Node.js 20+, TypeScript strict, CommonJS (no 'type: module'), express 5, pg, zod, jsonwebtoken, bcryptjs, cors, dotenv. Dev: typescript, tsx, vitest, supertest, @types/*.
Express 5 forwards errors thrown or rejected in async handlers to the error middleware. The catch-all 404 is app.use((req, res) => ...), never app.get('*').
Never destructure the property 'package' (reserved word in strict mode): read it as body.package.
Client: React 18+, TypeScript, Vite, react-router-dom, plain CSS. No UI library, no state library.
No ORM. Plain SQL through pg. Migrations are plain .sql files.
IDs are uuid. JSON timestamps are ISO-8601 strings. Dates are YYYY-MM-DD. JSON fields are camelCase, DB columns snake_case (repositories map).
pg returns numeric as string: select amount::float8 and load::float8.
Env: DATABASE_URL (required unless NODE_ENV is test), TEST_DATABASE_URL (required when NODE_ENV is test), JWT_SECRET (required; defaults to 'test-secret' only when NODE_ENV is test), PORT (default 4000), CLIENT_ORIGIN (default http://localhost:5173). env.ts loads .env with dotenv. When NODE_ENV is test, code uses TEST_DATABASE_URL only. No inline environment variables in npm scripts (Windows). Client env: VITE_API_URL (default http://localhost:4000).
Server npm scripts: dev, build, start (node dist/index.js), test, migrate, seed, concurrency.
Tests share one database, so vitest runs test files one at a time (fileParallelism false). A test file that changes data calls resetDb() in beforeEach.

## 2. Schema (server/src/db/migrations/001_init.sql)
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE TYPE user_role AS ENUM ('PLATFORM_ADMIN','GYM_ADMIN','TRAINER','MEMBER');
CREATE TYPE membership_status AS ENUM ('ACTIVE','EXPIRED','SUSPENDED');
CREATE TYPE class_status AS ENUM ('OPEN','CLOSED');
CREATE TYPE booking_status AS ENUM ('CONFIRMED','WAITLISTED','CANCELLED');

CREATE TABLE gym (
  gym_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  service_plan text NOT NULL DEFAULT 'basic',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE app_user (
  user_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  gym_id uuid REFERENCES gym(gym_id),
  name text NOT NULL,
  email text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  role user_role NOT NULL,
  assigned_trainer_id uuid REFERENCES app_user(user_id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((role = 'PLATFORM_ADMIN') = (gym_id IS NULL))
);
CREATE INDEX ON app_user(gym_id);
CREATE TABLE membership (
  membership_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  gym_id uuid NOT NULL REFERENCES gym(gym_id),
  member_id uuid NOT NULL REFERENCES app_user(user_id),
  package text NOT NULL,
  start_date date NOT NULL,
  end_date date NOT NULL,
  status membership_status NOT NULL DEFAULT 'ACTIVE',
  CHECK (end_date >= start_date)
);
CREATE INDEX ON membership(gym_id, member_id);
CREATE TABLE payment (
  payment_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  gym_id uuid NOT NULL REFERENCES gym(gym_id),
  membership_id uuid NOT NULL REFERENCES membership(membership_id),
  amount numeric(10,2) NOT NULL CHECK (amount > 0),
  paid_at timestamptz NOT NULL DEFAULT now(),
  method text NOT NULL
);
CREATE TABLE group_class (
  class_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  gym_id uuid NOT NULL REFERENCES gym(gym_id),
  trainer_id uuid NOT NULL REFERENCES app_user(user_id),
  name text NOT NULL,
  start_time timestamptz NOT NULL,
  capacity int NOT NULL CHECK (capacity > 0),
  status class_status NOT NULL DEFAULT 'OPEN'
);
CREATE INDEX ON group_class(gym_id, start_time);
CREATE TABLE booking (
  booking_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  gym_id uuid NOT NULL REFERENCES gym(gym_id),
  class_id uuid NOT NULL REFERENCES group_class(class_id),
  member_id uuid NOT NULL REFERENCES app_user(user_id),
  status booking_status NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  queued_at timestamptz
);
CREATE UNIQUE INDEX booking_one_active ON booking(class_id, member_id) WHERE status <> 'CANCELLED';
CREATE INDEX ON booking(class_id, status, queued_at, booking_id);
CREATE TABLE exercise (
  exercise_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  gym_id uuid REFERENCES gym(gym_id),
  name text NOT NULL
);
CREATE TABLE training_plan (
  plan_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  gym_id uuid NOT NULL REFERENCES gym(gym_id),
  member_id uuid NOT NULL REFERENCES app_user(user_id),
  trainer_id uuid NOT NULL REFERENCES app_user(user_id),
  version int NOT NULL,
  start_date date NOT NULL,
  is_current boolean NOT NULL DEFAULT true,
  UNIQUE (member_id, version)
);
CREATE UNIQUE INDEX plan_one_current ON training_plan(member_id) WHERE is_current;
CREATE TABLE plan_exercise (
  plan_id uuid NOT NULL REFERENCES training_plan(plan_id) ON DELETE CASCADE,
  exercise_id uuid NOT NULL REFERENCES exercise(exercise_id),
  position int NOT NULL,
  target_sets int NOT NULL CHECK (target_sets > 0),
  target_reps int NOT NULL CHECK (target_reps > 0),
  PRIMARY KEY (plan_id, position)
);
CREATE TABLE workout_log (
  log_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  gym_id uuid NOT NULL REFERENCES gym(gym_id),
  member_id uuid NOT NULL REFERENCES app_user(user_id),
  exercise_id uuid NOT NULL REFERENCES exercise(exercise_id),
  recorded_at timestamptz NOT NULL DEFAULT now(),
  set_number int NOT NULL CHECK (set_number > 0),
  repetitions int NOT NULL CHECK (repetitions > 0),
  load numeric(7,2) NOT NULL CHECK (load >= 0)
);
CREATE INDEX ON workout_log(member_id, recorded_at);
(If a column name needs quoting in SQL, quote it only in SQL. Never rename it.)

Migration metadata. server/src/db/migrate.ts creates and maintains schema_migrations(filename text PRIMARY KEY). This table is initialized by the migration runner before migration files are applied. 001_init.sql contains only the application schema, and seedDb() excludes schema_migrations from truncation

## 3. Types (server/src/types.ts, copied to client/src/types.ts)
export type Role = 'PLATFORM_ADMIN' | 'GYM_ADMIN' | 'TRAINER' | 'MEMBER';
export type MembershipStatus = 'ACTIVE' | 'EXPIRED' | 'SUSPENDED';
export type ClassStatus = 'OPEN' | 'CLOSED';
export type BookingStatus = 'CONFIRMED' | 'WAITLISTED' | 'CANCELLED';
export type EligibilityReason = 'NO_ACTIVE_MEMBERSHIP' | 'CLASS_CLOSED' | 'DUPLICATE_ACTIVE_BOOKING';
export type ErrorCode = 'VALIDATION' | 'UNAUTHENTICATED' | 'FORBIDDEN' | 'NOT_FOUND' | 'CONFLICT' | 'NOT_ELIGIBLE' | 'INTERNAL';
export interface AuthContext { userId: string; role: Role; gymId: string | null }
export interface Gym { gymId: string; name: string; servicePlan: string }
export interface User { userId: string; gymId: string | null; name: string; email: string; role: Role; assignedTrainerId: string | null }
export interface Membership { membershipId: string; gymId: string; memberId: string; package: string; startDate: string; endDate: string; status: MembershipStatus }
export interface Payment { paymentId: string; gymId: string; membershipId: string; amount: number; paidAt: string; method: string }
export interface GroupClass { classId: string; gymId: string; trainerId: string; name: string; startTime: string; capacity: number; status: ClassStatus }
export interface ClassWithCounts extends GroupClass { confirmedCount: number; waitlistCount: number }
export interface Booking { bookingId: string; gymId: string; classId: string; memberId: string; status: BookingStatus; createdAt: string; queuedAt: string | null }
export interface Exercise { exerciseId: string; gymId: string | null; name: string }
export interface PlanExercise { exerciseId: string; exerciseName: string; position: number; targetSets: number; targetReps: number }
export interface TrainingPlan { planId: string; gymId: string; memberId: string; trainerId: string; version: number; startDate: string; isCurrent: boolean; exercises: PlanExercise[] }
export interface WorkoutLog { logId: string; gymId: string; memberId: string; exerciseId: string; recordedAt: string; setNumber: number; repetitions: number; load: number }

## 4. Errors
Every error response: { error: { code: ErrorCode, message: string, details?: object } }.
HTTP: VALIDATION 400, UNAUTHENTICATED 401, FORBIDDEN 403, NOT_FOUND 404 (also for other-tenant records and unknown routes), CONFLICT 409, NOT_ELIGIBLE 409 with details.reason of type EligibilityReason, INTERNAL 500.
errorHandler mapping: AppError as declared; zod errors and malformed JSON bodies -> VALIDATION; Postgres 23505 (unique) -> CONFLICT; 23514 (check) and 23503 (foreign key) -> VALIDATION; anything else -> 500 INTERNAL with the message 'Internal error' (log the real error on the server, never send it). A service may handle a Postgres error itself first.
A MEMBER asking for another member's record gets 404 NOT_FOUND.
Login failure is always UNAUTHENTICATED with the same message for unknown email and wrong password.

## 5. Auth
JWT HS256, secret JWT_SECRET, expiry 8h, claims: sub (userId), role, gymId (null for PLATFORM_ADMIN). Header: Authorization: Bearer <token>.
Middleware order: authenticate -> requireRole(...roles) -> handler. authenticate sets req.auth: AuthContext.
gymIdOf(req) returns req.auth.gymId or throws FORBIDDEN.
Passwords: bcryptjs, cost 10.
Member invitations are signed HS256 with a key derived from JWT_SECRET for this purpose, expire after 24h, and bind one email to the issuing admin's gym. Public registration is the exception to req.auth tenant scoping: it gets its gym exclusively from the verified invitation. Invitation tokens are never session tokens. The existing unique email constraint prevents multiple accounts from being created with the same invitation.

## 6. API (all JSON; ids in the path are uuid; GYM = any gym user: GYM_ADMIN, TRAINER, MEMBER)
GET  /health -> { ok: true } (public)
POST /auth/login { email, password } -> { token, user: User } (public)
POST /auth/register { name, email, password, invitation } -> 201 { user: User } (public). The email must match the invitation, and the password must be at least 8 characters and at most 72 UTF-8 bytes. The resulting role is MEMBER. Invalid or expired invitation, or an email mismatch, returns 400 VALIDATION. Existing email returns 409 CONFLICT.
GET  /auth/me -> { user } (any)

GET  /users?role=  (GYM_ADMIN) -> { users: User[] } own gym
POST /users { name, email, password, role: 'TRAINER'|'MEMBER' } (GYM_ADMIN) -> 201 { user }; duplicate email CONFLICT
POST /users/invitations { email } (GYM_ADMIN) -> 201 { invitation: string }. The admin shares the invitation with the intended member.
PATCH /users/:id/trainer { trainerId: uuid|null } (GYM_ADMIN) -> { user }. Target must be a MEMBER of the gym, trainer a TRAINER of the gym, else NOT_FOUND.
GET  /trainer/members (TRAINER) -> { users } members assigned to the caller

GET  /memberships (GYM_ADMIN: all in gym; MEMBER: own) -> { memberships }
POST /memberships { memberId, package, startDate, endDate } (GYM_ADMIN) -> 201 { membership }
PATCH /memberships/:id { package?, startDate?, endDate?, status? } (GYM_ADMIN) -> { membership }
GET  /memberships/:id/payments (GYM_ADMIN) -> { payments }
POST /memberships/:id/payments { amount, method, paidAt? } (GYM_ADMIN) -> 201 { payment }

GET  /classes (GYM) -> { classes: ClassWithCounts[] } own gym, ordered by startTime
POST /classes { trainerId, name, startTime, capacity } (GYM_ADMIN) -> 201 { class }. trainerId must be a TRAINER of the gym.
PATCH /classes/:id { name?, startTime?, capacity?, status? } (GYM_ADMIN) -> { class }. capacity below confirmedCount -> CONFLICT.
POST /classes/:id/book (MEMBER) -> 201 { booking } with status CONFIRMED or WAITLISTED; ineligible -> NOT_ELIGIBLE
DELETE /bookings/:id (MEMBER own booking, GYM_ADMIN any in gym) -> { booking, promoted: Booking | null }. Already CANCELLED -> CONFLICT.
GET  /bookings/mine (MEMBER) -> { bookings: (Booking & { className: string, startTime: string })[] }
GET  /classes/:id/roster (GYM_ADMIN; TRAINER only if class.trainerId is the caller) -> { bookings: (Booking & { memberName: string })[] } non-cancelled, CONFIRMED first then WAITLISTED by queuedAt, bookingId

GET  /exercises (GYM) -> { exercises } global (gymId null) plus own gym
POST /exercises { name } (GYM_ADMIN, TRAINER) -> 201 { exercise } gym-scoped
GET  /members/:memberId/plans (GYM_ADMIN any in gym; TRAINER if assigned; MEMBER if self) -> { plans: TrainingPlan[] } newest version first
POST /members/:memberId/plans { startDate, exercises: [{ exerciseId, position, targetSets, targetReps }] } (TRAINER assigned only) -> 201 { plan }. exercises must be non-empty with unique positions (else VALIDATION); every exerciseId must be global or of the own gym (else NOT_FOUND). One transaction: version = max+1, previous is_current = false, new is_current = true.
POST /logs { exerciseId, setNumber, repetitions, load, recordedAt? } (MEMBER) -> 201 { log }. exerciseId must be global or of the own gym (else NOT_FOUND).
GET  /members/:memberId/logs?from=&to= (same access as plans read) -> { logs: WorkoutLog[] } newest first

## 7. Booking rules
Eligible means: class.status = OPEN, AND member has a membership with status ACTIVE and start_date <= class.start_time::date <= end_date, AND no booking of this member for this class with status <> CANCELLED.
Check order: CLASS_CLOSED, NO_ACTIVE_MEMBERSHIP, DUPLICATE_ACTIVE_BOOKING.
Book, one transaction: (1) SELECT ... FROM group_class WHERE class_id = $1 AND gym_id = $2 FOR UPDATE (none -> NOT_FOUND). (2) eligibility. (3) count CONFIRMED; if count < capacity insert CONFIRMED (queued_at null) else insert WAITLISTED with queued_at = clock_timestamp(), evaluated after the lock is held (never now(), which is the transaction start time and can break queue order). (4) commit. A unique violation on booking_one_active is reported as NOT_ELIGIBLE DUPLICATE_ACTIVE_BOOKING.
Cancel, one transaction: lock the class row; set booking CANCELLED; if it was CONFIRMED and class is OPEN, promote: iterate WAITLISTED of the class ordered by queued_at, booking_id; re-check membership eligibility for each; set the first eligible to CONFIRMED and return it as promoted; ineligible entries are skipped and stay WAITLISTED; if none, the place stays open (promoted null).

## 8. Seed data (npm run seed wipes all tables first, then inserts; password for every user: Passw0rd!)
Platform admin: platform@gymbridge.test (gym null).
Gym A 'Alpha Gym' and Gym B 'Beta Gym'. Per gym (suffix a or b): admin.a@gymbridge.test (GYM_ADMIN), trainer.a@gymbridge.test (TRAINER), member1.a ... member6.a @gymbridge.test (MEMBER, all assigned to that gym trainer). Names: 'Admin A', 'Trainer A', 'Member 1 A', etc.
Memberships: members 1 to 5 ACTIVE from today-30 to today+60, package 'Monthly'; member 6 EXPIRED from today-90 to today-5, package 'Monthly'. One payment of 500.00 method 'cash' for every membership.
Classes per gym, trainer = gym trainer, status OPEN: 'Spin Capacity-1' capacity 1 starts now+2 days; 'Yoga' capacity 10 starts now+3 days; 'HIIT' capacity 2 starts now+4 days.
Global exercises (gym null): Squat, Bench Press, Deadlift, Pull-up.
Totals: 2 gyms, 17 users, 12 memberships, 12 payments, 6 classes, 4 exercises.

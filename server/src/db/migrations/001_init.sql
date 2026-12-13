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

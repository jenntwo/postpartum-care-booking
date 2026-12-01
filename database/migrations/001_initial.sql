CREATE TABLE slots (
  id text PRIMARY KEY,
  date date NOT NULL,
  start_time time without time zone NOT NULL,
  duration_minutes integer NOT NULL DEFAULT 90 CHECK (duration_minutes = 90),
  available boolean NOT NULL DEFAULT true,
  name text,
  phone text,
  service text,
  booking_id text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT valid_day CHECK (start_time <= time '22:30'),
  CONSTRAINT unique_start UNIQUE (date,start_time),
  CONSTRAINT complete_booking CHECK (
    (booking_id IS NULL AND name IS NULL AND phone IS NULL AND service IS NULL)
    OR (booking_id IS NOT NULL AND available AND name IS NOT NULL AND phone IS NOT NULL AND service IS NOT NULL)
  ),
  CONSTRAINT no_overlapping_slots EXCLUDE USING gist (
    tsrange(date+start_time,date+start_time+interval '90 minutes','[)') WITH &&
  ) WHERE (available OR booking_id IS NOT NULL)
);
CREATE INDEX slots_upcoming ON slots(date,start_time) WHERE available;

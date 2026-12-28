-- Thadam360 schema. Text ids with a prefix, UTC timestamps, money in whole paise.
CREATE TABLE IF NOT EXISTS bdms (
  id text PRIMARY KEY, code text NOT NULL UNIQUE, name text NOT NULL, territory text NOT NULL,
  pin_hash text NOT NULL, active boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now());

CREATE TABLE IF NOT EXISTS outlets (
  id text PRIMARY KEY, code text NOT NULL UNIQUE, name text NOT NULL,
  type text NOT NULL CHECK (type IN ('multi_brand','single_brand','large_format')),
  town text NOT NULL, territory text NOT NULL, lat double precision, lng double precision,
  shares_location_with integer NOT NULL DEFAULT 0, assigned_bdm_id text REFERENCES bdms(id),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','closed','unavailable_until')),
  unavailable_until date, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
-- Other rows of the outlet master that are this same shop: [{"code","name"}]. Their billing and visits are counted here.
ALTER TABLE outlets ADD COLUMN IF NOT EXISTS also_listed_as jsonb NOT NULL DEFAULT '[]';
-- What the outlet master said, kept only when billing overruled it.
ALTER TABLE outlets ADD COLUMN IF NOT EXISTS overruled_status text;
-- 0 is cash on delivery. NULL means the outlet master did not say.
ALTER TABLE outlets ADD COLUMN IF NOT EXISTS credit_days integer;
CREATE INDEX IF NOT EXISTS outlets_territory ON outlets(territory);

CREATE TABLE IF NOT EXISTS outlet_qr_tokens (
  id text PRIMARY KEY, outlet_id text NOT NULL REFERENCES outlets(id), token_hash text NOT NULL UNIQUE,
  issued_at timestamptz NOT NULL, revoked_at timestamptz, created_at timestamptz NOT NULL DEFAULT now());
CREATE UNIQUE INDEX IF NOT EXISTS one_live_qr ON outlet_qr_tokens(outlet_id) WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS billing_monthly (
  outlet_id text NOT NULL REFERENCES outlets(id), month text NOT NULL, amount_paise bigint NOT NULL CHECK (amount_paise >= 0),
  PRIMARY KEY (outlet_id, month));

CREATE TABLE IF NOT EXISTS legacy_visits (
  id text PRIMARY KEY, outlet_id text, bdm_id text, visited_at timestamptz, notes text,
  anomaly_flags text[] NOT NULL DEFAULT '{}', created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS legacy_outlet ON legacy_visits(outlet_id);

CREATE TABLE IF NOT EXISTS plans (
  id text PRIMARY KEY, bdm_id text NOT NULL REFERENCES bdms(id), plan_date date NOT NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('draft','active','closed')),
  generated_by text NOT NULL, model text, prompt_version text, left_out jsonb NOT NULL DEFAULT '[]',
  version integer NOT NULL DEFAULT 1, created_at timestamptz NOT NULL, updated_at timestamptz NOT NULL,
  UNIQUE (bdm_id, plan_date));

CREATE TABLE IF NOT EXISTS plan_stops (
  id text PRIMARY KEY, plan_id text NOT NULL REFERENCES plans(id), outlet_id text NOT NULL REFERENCES outlets(id),
  position integer NOT NULL, score integer NOT NULL, score_breakdown jsonb NOT NULL,
  objective text NOT NULL, reason text NOT NULL,
  origin text NOT NULL CHECK (origin IN ('suggested','added_by_bdm','replacement')),
  state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','visited','unavailable','removed')),
  urgent boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL, updated_at timestamptz NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS one_outlet_per_plan ON plan_stops(plan_id, outlet_id) WHERE state <> 'removed';

CREATE TABLE IF NOT EXISTS plan_changes (
  id text PRIMARY KEY, plan_id text NOT NULL REFERENCES plans(id), stop_id text,
  action text NOT NULL CHECK (action IN ('add','remove','replace','reorder','mark_unavailable')),
  before jsonb, after jsonb, reason text NOT NULL, actor_id text NOT NULL, at timestamptz NOT NULL);

CREATE TABLE IF NOT EXISTS visits (
  id text PRIMARY KEY, bdm_id text NOT NULL REFERENCES bdms(id), outlet_id text NOT NULL REFERENCES outlets(id),
  plan_stop_id text REFERENCES plan_stops(id),
  status text NOT NULL CHECK (status IN ('checked_in','checked_out','submitted','auto_closed')),
  checkin_at timestamptz NOT NULL, checkout_at timestamptz, device_checkin_at timestamptz, device_checkout_at timestamptz,
  duration_seconds integer, qr_result text NOT NULL,
  gps_lat double precision, gps_lng double precision, gps_accuracy_m double precision,
  gps_result text NOT NULL, gps_distance_m integer, gps_is_mock boolean,
  exceptions text[] NOT NULL DEFAULT '{}', checklist_generated_by text, submitted_at timestamptz,
  created_at timestamptz NOT NULL, updated_at timestamptz NOT NULL);
CREATE INDEX IF NOT EXISTS visits_outlet ON visits(outlet_id);
-- The database, not the app, guarantees one open visit per BDM.
CREATE UNIQUE INDEX IF NOT EXISTS one_open_visit ON visits(bdm_id) WHERE status = 'checked_in';

CREATE TABLE IF NOT EXISTS checklist_items (
  id text PRIMARY KEY, visit_id text NOT NULL REFERENCES visits(id), position integer NOT NULL, topic text NOT NULL,
  prompt text NOT NULL, why text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','done','not_today','blocked')),
  note text, created_at timestamptz NOT NULL, updated_at timestamptz NOT NULL, UNIQUE (visit_id, position));

CREATE TABLE IF NOT EXISTS visit_notes (
  id text PRIMARY KEY, visit_id text NOT NULL UNIQUE REFERENCES visits(id), source text NOT NULL, language text NOT NULL,
  audio_url text, transcript_raw text, transcription_status text NOT NULL DEFAULT 'none', text text,
  created_at timestamptz NOT NULL, updated_at timestamptz NOT NULL);

CREATE TABLE IF NOT EXISTS findings (
  id text PRIMARY KEY, visit_id text NOT NULL REFERENCES visits(id), position integer NOT NULL DEFAULT 0,
  kind text NOT NULL CHECK (kind IN ('barrier','distributor_commitment','retailer_intent','required_action')),
  category text, text text NOT NULL, owner text, due_date date,
  certainty text NOT NULL CHECK (certainty IN ('confirmed','tentative')),
  state text NOT NULL CHECK (state IN ('draft','confirmed','rejected')),
  source_quote text, generated_by text, model text, prompt_version text,
  created_at timestamptz NOT NULL, updated_at timestamptz NOT NULL);
CREATE INDEX IF NOT EXISTS findings_visit ON findings(visit_id);

CREATE TABLE IF NOT EXISTS acknowledgments (
  id text PRIMARY KEY, visit_id text NOT NULL REFERENCES visits(id), channel text NOT NULL CHECK (channel IN ('link','assisted')),
  token_hash text UNIQUE, expires_at timestamptz,
  status text NOT NULL CHECK (status IN ('pending','acknowledged','disputed','declined','unavailable','expired')),
  summary jsonb NOT NULL, responder_name text, comment text, responded_at timestamptz,
  responder_ip_hash text, user_agent text, created_at timestamptz NOT NULL);
CREATE INDEX IF NOT EXISTS ack_visit ON acknowledgments(visit_id);

CREATE TABLE IF NOT EXISTS commitments (
  id text PRIMARY KEY, outlet_id text NOT NULL REFERENCES outlets(id), visit_id text, finding_id text,
  responsible_type text, responsible_name text, description text NOT NULL, due_date date,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','in_progress','completed','cancelled')),
  is_overdue boolean NOT NULL DEFAULT false, is_escalated boolean NOT NULL DEFAULT false,
  reschedule_count integer NOT NULL DEFAULT 0, resolution text, resolved_by text, resolved_at timestamptz,
  version integer NOT NULL DEFAULT 1, created_at timestamptz NOT NULL, updated_at timestamptz NOT NULL);
CREATE INDEX IF NOT EXISTS commitments_outlet ON commitments(outlet_id);

CREATE TABLE IF NOT EXISTS reminders (
  id text PRIMARY KEY, commitment_id text NOT NULL REFERENCES commitments(id),
  kind text NOT NULL CHECK (kind IN ('due_tomorrow','overdue','escalated')),
  scheduled_for timestamptz NOT NULL, sent_at timestamptz);

CREATE TABLE IF NOT EXISTS audit_log (
  seq bigserial, id text PRIMARY KEY, entity_type text NOT NULL, entity_id text NOT NULL, action text NOT NULL,
  field text, old_value text, new_value text, actor_type text NOT NULL, actor_id text, reason text, at timestamptz NOT NULL);
CREATE INDEX IF NOT EXISTS audit_entity ON audit_log(entity_type, entity_id);

CREATE TABLE IF NOT EXISTS idempotency_keys (
  key text NOT NULL, actor_id text NOT NULL, route text NOT NULL, request_hash text NOT NULL,
  response_status integer, response_body text, created_at timestamptz NOT NULL, PRIMARY KEY (key, actor_id, route));

CREATE TABLE IF NOT EXISTS config (key text PRIMARY KEY, value jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now());

CREATE TABLE IF NOT EXISTS sessions (
  token_hash text PRIMARY KEY, role text NOT NULL, bdm_id text, expires_at timestamptz NOT NULL, revoked_at timestamptz);

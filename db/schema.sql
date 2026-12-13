-- Mud Beaver Sikkim schema (PostgreSQL)

CREATE TABLE IF NOT EXISTS contacts (
    id          SERIAL PRIMARY KEY,
    name        TEXT        NOT NULL,
    email       TEXT        NOT NULL,
    subject     TEXT        NOT NULL,
    message     TEXT        NOT NULL,
    date        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS service_requests (
    id           SERIAL PRIMARY KEY,
    name         TEXT        NOT NULL,
    email        TEXT        NOT NULL,
    mobile       BIGINT      NOT NULL,
    service_type TEXT        NOT NULL,
    message      TEXT        NOT NULL,
    date         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS appointments (
    id           SERIAL PRIMARY KEY,
    name         TEXT        NOT NULL,
    email        TEXT        NOT NULL,
    mobile       BIGINT      NOT NULL,
    service_type TEXT        NOT NULL,
    message      TEXT        NOT NULL,
    date         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS requirements (
    id           SERIAL PRIMARY KEY,
    name         TEXT        NOT NULL,
    email        TEXT        NOT NULL,
    address      TEXT        NOT NULL,
    phone        BIGINT      NOT NULL,
    site_details TEXT        NOT NULL,
    area         NUMERIC     NOT NULL,
    budget       NUMERIC     NOT NULL,
    category     TEXT        NOT NULL,
    services     TEXT        NOT NULL,
    message      TEXT        NOT NULL,
    date         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS internships (
    id            SERIAL PRIMARY KEY,
    name          TEXT        NOT NULL,
    date_of_birth TEXT        NOT NULL,
    email         TEXT        NOT NULL,
    phone         BIGINT      NOT NULL,
    address       TEXT        NOT NULL,
    city          TEXT        NOT NULL,
    region        TEXT        NOT NULL,
    zip_code      INTEGER     NOT NULL,
    institution   TEXT        NOT NULL,
    screenshot    TEXT        NOT NULL,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS blogs (
    id         SERIAL PRIMARY KEY,
    title      TEXT        NOT NULL,
    content    TEXT        NOT NULL,
    image      TEXT[]      NOT NULL DEFAULT '{}',
    image_id   TEXT[]      NOT NULL DEFAULT '{}',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Managed team profiles; photos live in TEAM_UPLOAD_DIR, never in the database.
CREATE TABLE IF NOT EXISTS team_members (
    id SERIAL PRIMARY KEY,
    name VARCHAR(120) NOT NULL,
    role VARCHAR(160) NOT NULL,
    bio TEXT NOT NULL DEFAULT '',
    image_filename TEXT NOT NULL,
    featured BOOLEAN NOT NULL DEFAULT FALSE,
    sort_order INTEGER NOT NULL DEFAULT 0 CHECK (sort_order BETWEEN 0 AND 99999),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS team_members_order ON team_members (sort_order, id);

-- Stable identifiers keep starter articles from duplicating on repeated imports.
ALTER TABLE blogs ADD COLUMN IF NOT EXISTS seed_key TEXT UNIQUE;

-- Optional editorial metadata; public pages fall back to title and article text.
ALTER TABLE blogs ADD COLUMN IF NOT EXISTS seo_title VARCHAR(120) NOT NULL DEFAULT '';
ALTER TABLE blogs ADD COLUMN IF NOT EXISTS seo_description VARCHAR(200) NOT NULL DEFAULT '';

-- Site-wide switches controlled from the admin workspace
CREATE TABLE IF NOT EXISTS site_settings (
    key        TEXT PRIMARY KEY,
    value      JSONB       NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Internship applications are open until an admin closes them
INSERT INTO site_settings (key, value)
VALUES ('internship_open', 'true')
ON CONFLICT (key) DO NOTHING;

-- Review status for internship applications (managed in the admin workspace)
ALTER TABLE internships ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'new';
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'internships_status_check') THEN
        ALTER TABLE internships ADD CONSTRAINT internships_status_check
            CHECK (status IN ('new', 'reviewed', 'contacted'));
    END IF;
END $$;
CREATE INDEX IF NOT EXISTS internships_created_at_idx ON internships (created_at DESC);

-- Applicant background. Earlier applications were all from institutes, so they
-- default to 'institute'; institution holds the institute name only for those.
ALTER TABLE internships ADD COLUMN IF NOT EXISTS background TEXT NOT NULL DEFAULT 'institute';
ALTER TABLE internships ALTER COLUMN institution DROP NOT NULL;
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'internships_background_check') THEN
        ALTER TABLE internships ADD CONSTRAINT internships_background_check
            CHECK (background IN ('institute', 'professional', 'enthusiast'));
    END IF;
END $$;

-- Online payments (Razorpay). Earlier applications paid by QR and uploaded a
-- screenshot, so they keep payment_status 'screenshot'. amount is in rupees.
ALTER TABLE internships ALTER COLUMN screenshot DROP NOT NULL;
ALTER TABLE internships ADD COLUMN IF NOT EXISTS payment_status TEXT NOT NULL DEFAULT 'screenshot';
ALTER TABLE internships ADD COLUMN IF NOT EXISTS amount INTEGER;
ALTER TABLE internships ADD COLUMN IF NOT EXISTS razorpay_order_id TEXT;
ALTER TABLE internships ADD COLUMN IF NOT EXISTS razorpay_payment_id TEXT;
ALTER TABLE internships ADD COLUMN IF NOT EXISTS paid_at TIMESTAMPTZ;
CREATE UNIQUE INDEX IF NOT EXISTS internships_razorpay_order_idx ON internships (razorpay_order_id);
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'internships_payment_status_check') THEN
        ALTER TABLE internships ADD CONSTRAINT internships_payment_status_check
            CHECK (payment_status IN ('screenshot', 'pending', 'paid'));
    END IF;
END $$;

-- Applicant categories and fee options are managed from the admin workspace
-- (site_settings 'internship_pricing'), so background is no longer a fixed list.
-- Labels are copied onto each application so renaming or removing a category
-- or option later doesn't change past records.
ALTER TABLE internships DROP CONSTRAINT IF EXISTS internships_background_check;
ALTER TABLE internships ADD COLUMN IF NOT EXISTS background_label TEXT;
ALTER TABLE internships ADD COLUMN IF NOT EXISTS fee_option TEXT;
ALTER TABLE internships ADD COLUMN IF NOT EXISTS fee_option_label TEXT;
UPDATE internships SET background_label = CASE background
        WHEN 'institute' THEN 'Student'
        WHEN 'professional' THEN 'Working professional'
        WHEN 'enthusiast' THEN 'Natural building / sustainability enthusiast'
        ELSE background END
WHERE background_label IS NULL;
-- Earlier online fees: institutes paid for training only; professionals and
-- enthusiasts paid for training with food & lodging
UPDATE internships SET
    fee_option = CASE background WHEN 'institute' THEN 'training' ELSE 'stay' END,
    fee_option_label = CASE background WHEN 'institute' THEN 'Training only' ELSE 'Training with food & lodging' END
WHERE fee_option IS NULL AND payment_status IN ('pending', 'paid');

-- One-time codes that verify an applicant's email before they can apply.
-- Only hashes are stored; token_hash is issued once the code is entered.
CREATE TABLE IF NOT EXISTS email_otps (
    id          SERIAL PRIMARY KEY,
    email       TEXT        NOT NULL,
    code_hash   TEXT        NOT NULL,
    attempts    INTEGER     NOT NULL DEFAULT 0,
    expires_at  TIMESTAMPTZ NOT NULL,
    token_hash  TEXT        UNIQUE,
    verified_at TIMESTAMPTZ,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS email_otps_email_idx ON email_otps (email, created_at DESC);

-- Admin accounts. Created only from the server CLI (npm run admin:create); there is no register route.
CREATE TABLE IF NOT EXISTS admin_users (
    id            SERIAL PRIMARY KEY,
    username      VARCHAR(64) NOT NULL UNIQUE,
    password_hash TEXT        NOT NULL,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Files attached to a project enquiry: [{ kind, file, type, name }]
-- kind: drawings | site_photos | references; files live in REQUIREMENT_UPLOAD_DIR
ALTER TABLE requirements ADD COLUMN IF NOT EXISTS attachments JSONB NOT NULL DEFAULT '[]'::jsonb;

-- Project briefs for converted clients. The admin creates one per client and
-- shares the private link (/brief/<token>); the client fills it in once.
-- answers: the brief fields; attachments: same shape as requirements.attachments
CREATE TABLE IF NOT EXISTS client_briefs (
    id           SERIAL PRIMARY KEY,
    token        TEXT        NOT NULL UNIQUE,
    name         VARCHAR(120) NOT NULL,
    email        VARCHAR(200) NOT NULL DEFAULT '',
    phone        VARCHAR(20)  NOT NULL DEFAULT '',
    note         VARCHAR(500) NOT NULL DEFAULT '',
    status       TEXT        NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'submitted')),
    answers      JSONB,
    attachments  JSONB       NOT NULL DEFAULT '[]'::jsonb,
    submitted_at TIMESTAMPTZ,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS client_briefs_created_at_idx ON client_briefs (created_at DESC);

-- Design follow-up form, managed on the admin "Design follow-up" tab: the work
-- sections a client picks from (e.g. Wall work) and, inside each, the options
-- they can choose (e.g. Rammed earth). A section without options is a plain
-- "I need this" card. Pictures live in FOLLOWUP_UPLOAD_DIR, never in the database.
CREATE TABLE IF NOT EXISTS followup_sections (
    id             SERIAL PRIMARY KEY,
    title          VARCHAR(120)  NOT NULL,
    info           VARCHAR(1500) NOT NULL DEFAULT '',
    image_filename TEXT,
    sort_order     INTEGER NOT NULL DEFAULT 0 CHECK (sort_order BETWEEN 0 AND 99999),
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS followup_options (
    id             SERIAL PRIMARY KEY,
    section_id     INTEGER NOT NULL REFERENCES followup_sections (id) ON DELETE CASCADE,
    title          VARCHAR(120)  NOT NULL,
    info           VARCHAR(1500) NOT NULL DEFAULT '',
    image_filename TEXT,
    sort_order     INTEGER NOT NULL DEFAULT 0 CHECK (sort_order BETWEEN 0 AND 99999),
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS followup_options_section_idx ON followup_options (section_id, sort_order, id);

-- The starting sections, added once. The marker stops them coming back if an
-- admin deletes them later.
WITH first_run AS (
    INSERT INTO site_settings (key, value) VALUES ('followup_seeded', 'true')
    ON CONFLICT (key) DO NOTHING
    RETURNING key
)
INSERT INTO followup_sections (title, sort_order)
SELECT seed.title, seed.n
FROM first_run,
     unnest(ARRAY['Excavation & foundation', 'Wall work / technique', 'Roof system',
                  'Plaster & finishing', 'Electricals & plumbing', 'Tiles'])
         WITH ORDINALITY AS seed(title, n);

-- Each brief's follow-up. It has its own private link (/follow-up/<followup_token>)
-- that an admin emails or copies once the brief is in. followup holds the
-- client's choices with their titles copied in, so editing or deleting a
-- section or option later never changes what a client chose.
ALTER TABLE client_briefs ADD COLUMN IF NOT EXISTS followup_token TEXT NOT NULL DEFAULT replace(gen_random_uuid()::text, '-', '');
CREATE UNIQUE INDEX IF NOT EXISTS client_briefs_followup_token_idx ON client_briefs (followup_token);
ALTER TABLE client_briefs ADD COLUMN IF NOT EXISTS followup_status TEXT NOT NULL DEFAULT 'pending';
ALTER TABLE client_briefs ADD COLUMN IF NOT EXISTS followup JSONB;
ALTER TABLE client_briefs ADD COLUMN IF NOT EXISTS followup_submitted_at TIMESTAMPTZ;
ALTER TABLE client_briefs ADD COLUMN IF NOT EXISTS followup_emailed_at TIMESTAMPTZ;
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'client_briefs_followup_status_check') THEN
        ALTER TABLE client_briefs ADD CONSTRAINT client_briefs_followup_status_check
            CHECK (followup_status IN ('pending', 'submitted'));
    END IF;
END $$;

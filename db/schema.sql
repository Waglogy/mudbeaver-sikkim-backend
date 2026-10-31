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

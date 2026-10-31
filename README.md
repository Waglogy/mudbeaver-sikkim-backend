# mudbeaversikkim — backend

Express + PostgreSQL API for the Mud Beaver Sikkim website.

## Setup

```bash
cp .env.example .env      # then fill in the Cloudinary keys
npm install
npm run db:up             # starts Postgres in Docker; tables are created on first start
npm run dev               # http://localhost:4000
```

`npm run db:migrate` re-applies `db/schema.sql` (safe to run any time, e.g. against a hosted database).
`npm run db:down` stops the database container (data is kept in the `pgdata` volume).

> Port 5000 is avoided on purpose: macOS uses it for the AirPlay Receiver.

## API

| Method | Path                   | Body                                                                                                   |
| ------ | ---------------------- | ------------------------------------------------------------------------------------------------------ |
| GET    | `/api/health`          |                                                                                                        |
| GET    | `/api/blogs`           |                                                                                                        |
| POST   | `/api/contact`         | `name, email, subject, message`                                                                        |
| POST   | `/api/services`        | `name, email, mobile, service_type, message`                                                           |
| POST   | `/api/appointment`     | `username, email, mobile, service_type, message`                                                       |
| POST   | `/api/requirements`    | `username, email, address, phone, site_details, area, budget, category, services, message`             |
| POST   | `/api/internship`      | multipart: `name, date_of_birth, email, phone, address, city, region, zip_code, institution, image`    |
| GET    | `/api/internship-data` |                                                                                                        |

## made with ❤️ by Waglogy.

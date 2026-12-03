# mudbeaversikkim — backend

Express + PostgreSQL API for the Mud Beaver Sikkim website.

## Setup

```bash
cp .env.example .env
npm install
npm run db:up             # starts Postgres in Docker; tables are created on first start
npm run admin:create -- admin   # prompts for a password (12+ characters)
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
| POST   | `/api/internship/otp`  | JSON: `email`. Emails a 6-digit code (valid 10 min; 1 per minute, 5 per hour per email) |
| POST   | `/api/internship/otp/verify` | JSON: `email, code`. Returns `token` (valid 2 h) |
| POST   | `/api/internship`      | JSON: `name, date_of_birth, email, email_token, phone, address, city, region, zip_code, background (institute / professional / enthusiast), institution (required for institute)`. Saves the application as payment pending and returns a Razorpay order |
| POST   | `/api/internship/payment/verify` | JSON: Razorpay Checkout's `razorpay_order_id, razorpay_payment_id, razorpay_signature`. Marks the application paid |
| GET    | `/api/internship-data` |                                                                                                        |

## made with ❤️ by Waglogy.


## Team admin

- Open the frontend at `/admin`. The admin is separate from the public site layout.
- Admin accounts are stored in the `admin_users` table (scrypt-hashed passwords). There is no register route; create accounts from the server shell with `npm run admin:create -- <username>` (prompts for a 12+ character password; running it again for an existing username resets the password). Remove one with `npm run admin:delete -- <username>`. In production: `docker exec -it mudbeaver-backend node db/create-admin.js <username>`. Deleting an admin or changing a password doesn't end sessions that are already signed in; restart the backend to sign everyone out.
- Run `npm run db:migrate`, then `npm run db:seed-teams` from the backend directory. The seed imports the 16 existing profiles and converts their original portraits to WebP. It skips an already populated team table, so edits are preserved. Run this import only for initial setup; it deliberately repopulates an empty table if explicitly run again.
- Start the backend and frontend as usual. Both the homepage and `/teams` load `/api/teams`. Homepage profiles have `featured=true`, and both lists sort by display order, then ID.
- The admin can add, edit, replace photos, set homepage visibility and display order, and delete profiles. Deleting a member removes their stored portrait; replacing a photo removes the previous file after the database update succeeds.
- Images accept still JPEG, PNG and WebP only, up to 8 MB / 25 megapixels. The server validates image contents, corrects orientation, strips metadata, limits dimensions to 1200 × 1500, and writes a unique `.webp` file. PostgreSQL stores only the filename and profile fields.
- Files default to `backend/uploads/teams`. Set an absolute `TEAM_UPLOAD_DIR` for a persistent server volume. Back up this directory together with PostgreSQL; ephemeral hosting filesystems must use a mounted persistent volume. Images are served through `/api/team-images/`, including the existing Next.js API proxy.
- Set `CORS_ORIGIN` to the exact frontend origin(s), comma separated, without trailing slashes. Admin writes require an allowed Origin and a custom request header. Sessions use HttpOnly, SameSite=Strict cookies; production requires HTTPS for Secure cookies. Sessions expire after eight hours, are invalidated on logout, and are kept in server memory, so a backend restart signs admins out. Multiple backend instances need sticky sessions or a shared session store.
- Failed logins are limited to ten attempts per IP per 15 minutes. Behind a reverse proxy, configure Express `trust proxy` for that specific trusted proxy before relying on per-client IP limits.
- Run `npm run test:teams` against a local development PostgreSQL database. Tests create and drop their own uniquely named schema and temporary image directory; they do not edit the site's team records.


## Blog management

Open `/admin`, sign in with the existing admin credentials, and select **Blog articles**. Add, edit, or delete an article, remove individual photos, or choose a saved photo as the cover. Saving publishes immediately to `/blog`. Title and article text are required; zero to five photos are optional. Each photo must be a still JPG, PNG, or WebP, up to 8 MB and 25 megapixels. Article text supports paragraphs and is rendered as plain text.

Images are validated and converted to WebP (maximum 1800 × 1800) in `backend/uploads/blogs`, served at `/api/blog-images/`. Set an absolute `BLOG_UPLOAD_DIR` for a persistent server volume; back it up with PostgreSQL. Updates retain only photos belonging to the article; removed files are cleaned up after the database commit. Failed uploads clean up newly created files. Existing external photo URLs are retained as-is until removed from the article; external files are not deleted.

Run `npm run db:migrate` and `npm run db:seed-blogs` in the backend directory to add three starter articles. These use original general-interest text and existing site photography; they do not describe invented completed projects. Stable seed keys prevent duplicates and preserve edits on repeated runs. Explicitly re-running the seed after deleting a starter article recreates it. Use `npm run test:blogs` for isolated database and file-storage integration checks.


## Internship applications and payments

Applicants verify their email with a one-time code (sent with Nodemailer over SMTP), fill in the form and pay with Razorpay. The fee depends on their background (institute, working professional, enthusiast) and is set by admins on the Internship page of the admin workspace. The application is saved as *payment pending* when Razorpay Checkout opens and marked *paid* once Razorpay Checkout returns and the payment signature is verified. A Razorpay webhook (`POST /api/internship/payment/webhook`, events `payment.captured` and `order.paid`, secret in `RAZORPAY_WEBHOOK_SECRET`) also marks it paid, so payments still land if the applicant closes the page or the UPI app doesn't return to the browser. As a safety net the server also checks Razorpay for captured payments still marked pending (last 30 days on startup, then the last 2 days every 10 minutes), marks them paid and emails the receipt. For a longer one-off look-back, run `npm run payments:reconcile -- <days>`. Applicants get an email receipt.

Set `SMTP_*`, `MAIL_FROM` and `RAZORPAY_*` in `.env` (see `.env.example`).

## Internship payment files

Applications made before online payment have a payment screenshot. Payment screenshots (JPG, PNG, WebP) and PDF receipts, up to 10 MB, are stored on disk in `backend/uploads/internships` (set an absolute `INTERNSHIP_UPLOAD_DIR` for a persistent volume; back it up with PostgreSQL). Images are validated and re-encoded to WebP with metadata stripped; PDFs are checked for a PDF header and stored as-is. Files are named with random UUIDs and served only to signed-in admins at `/api/admin/internship-files/`. Applications submitted earlier keep their existing Cloudinary URLs.

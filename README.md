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

`npm run db:migrate` re-applies `db/schema.sql` (safe to run any time, e.g. against a hosted database). The server also applies it on every start and exits if the database can't be reached.
`npm run db:down` stops the database container (data is kept in the `pgdata` volume).

> Port 5000 is avoided on purpose: macOS uses it for the AirPlay Receiver.

## API

JSON and URL-encoded bodies are limited to 100 KB (4 KB on `/api/admin`); files are sent as multipart uploads, whose limits are listed below.

### Public

| Method | Path | Body / notes |
| ------ | ---- | ------------ |
| GET    | `/api/health` | |
| GET    | `/api/blogs` | Published articles |
| GET    | `/api/blogs/:id` | One article |
| GET    | `/api/teams` | Team profiles |
| GET    | `/api/team-images/<file>`, `/api/blog-images/<file>`, `/api/followup-images/<file>` | Stored photos |
| GET    | `/api/settings/internship` | Whether applications are open, and the current categories, fee options and prices |
| POST   | `/api/contact` | `name, email, subject, message` |
| POST   | `/api/services` | `name, email, mobile, service_type, message` |
| POST   | `/api/appointment` | `username, email, mobile, service_type, message` |
| POST   | `/api/requirements` | `username, email, address, phone, site_details, area, budget, category, services, message`. Optional multipart files: `drawings`, `site_photos`, `references` (see [Project enquiries and client briefs](#project-enquiries-and-client-briefs)) |
| POST   | `/api/internship/otp` | JSON: `email`. Emails a 6-digit code (valid 10 min; 1 per minute, 5 per hour per email) |
| POST   | `/api/internship/otp/verify` | JSON: `email, code`. Returns `token` (valid 2 h) |
| POST   | `/api/internship` | JSON: `name, date_of_birth, email, email_token, phone, address, city, region, zip_code, background` (a category ID from the admin pricing), `fee_option` (a fee option ID from the admin pricing), `institution` (required when the category asks for it). Saves the application as payment pending and returns a Razorpay order |
| POST   | `/api/internship/payment/verify` | JSON: Razorpay Checkout's `razorpay_order_id, razorpay_payment_id, razorpay_signature`. Marks the application paid |
| POST   | `/api/internship/payment/webhook` | Called by Razorpay, not the site. Raw body, signed with `RAZORPAY_WEBHOOK_SECRET` |
| GET    | `/api/client-briefs/:token` | Who a brief link is for and whether it can still be filled in |
| POST   | `/api/client-briefs/:token` | The client's brief answers, with optional files as for `/api/requirements`. Accepted once unless an admin reopens it |
| GET    | `/api/followups/:token` | The client's brief and the follow-up questions, while the brief is in and the follow-up is unanswered (see [Design follow-up](#design-follow-up)) |
| POST   | `/api/followups/:token` | JSON `sections: [{ id, options }]` (option IDs; an empty list asks for advice), optional `note`. Accepted once unless an admin reopens it |

### Admin

Every `/api/admin` route except login and logout needs a signed-in session. Writes also need an allowed `Origin` and the header `X-Admin-Request: 1` (see [Team admin](#team-admin)).

| Method | Path | Purpose |
| ------ | ---- | ------- |
| POST   | `/api/admin/login`, `/api/admin/logout` | JSON `username, password` to sign in |
| GET    | `/api/admin/session` | The signed-in username |
| GET, POST | `/api/admin/teams` | List team members, add one (multipart, `image`) |
| PUT, DELETE | `/api/admin/teams/:id` | Edit or delete a member |
| PUT    | `/api/admin/teams/order` | JSON `ids` in display order |
| GET, POST | `/api/admin/blogs` | List articles, add one (multipart, up to 5 photos) |
| PUT, DELETE | `/api/admin/blogs/:id` | Edit or delete an article |
| PUT    | `/api/admin/settings/internship` | JSON `open` (true or false) |
| PUT    | `/api/admin/settings/internship-pricing` | Applicant categories, fee options and prices |
| GET    | `/api/admin/internships` | Applications; query `search, status, background, payment` |
| PATCH, DELETE | `/api/admin/internships/:id` | JSON `status` (`new`, `reviewed`, `contacted`), or delete |
| GET    | `/api/admin/payments` | Razorpay payments; query `search, payment` (`paid` or `pending`), `from, to` (YYYY-MM-DD) |
| GET    | `/api/admin/submissions` | Counts per form |
| GET    | `/api/admin/submissions/:form` | `contacts`, `services`, `appointments` or `requirements` |
| DELETE | `/api/admin/submissions/:form/:id` | Delete a submission and its files |
| GET, POST | `/api/admin/client-briefs` | List briefs, create one (JSON `name`, optional `email, phone, note`) |
| POST   | `/api/admin/client-briefs/:id/reopen` | Let the client send the brief again |
| DELETE | `/api/admin/client-briefs/:id` | Delete a brief and its files |
| POST   | `/api/admin/client-briefs/:id/followup/email` | Email the follow-up link to the address in the client's brief |
| POST   | `/api/admin/client-briefs/:id/followup/reopen` | Let the client send the follow-up again |
| GET    | `/api/admin/followup` | The follow-up questions: sections and their options |
| POST   | `/api/admin/followup/sections` | Add a section (multipart `title`, `info`, optional `image`) |
| PUT, DELETE | `/api/admin/followup/sections/:id` | Edit a section (`remove_image=true` drops its picture), or delete it with its options |
| PUT    | `/api/admin/followup/sections/order` | JSON `ids` in display order |
| POST   | `/api/admin/followup/sections/:id/options` | Add an option to a section (multipart, as for sections) |
| PUT    | `/api/admin/followup/sections/:id/options/order` | JSON `ids` in display order |
| PUT, DELETE | `/api/admin/followup/options/:id` | Edit or delete an option |
| GET    | `/api/admin/internship-files/<file>`, `/api/admin/requirement-files/<file>` | Private uploaded files |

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

Applicants verify their email with a one-time code (sent with Nodemailer over SMTP), fill in the form and pay with Razorpay. On the Internship page of the admin workspace, admins open or close applications and manage the applicant categories (for example student or working professional), the fee options (for example training only, or training with food & lodging) and the price of each pair. Each application keeps the category and option labels it was made with, so later renames don't change past records. The application is saved as *payment pending* when Razorpay Checkout opens and marked *paid* once Razorpay Checkout returns and the payment signature is verified. A Razorpay webhook (`POST /api/internship/payment/webhook`, events `payment.captured` and `order.paid`, secret in `RAZORPAY_WEBHOOK_SECRET`) also marks it paid, so payments still land if the applicant closes the page or the UPI app doesn't return to the browser. As a safety net the server also checks Razorpay for captured payments still marked pending (last 30 days on startup, then the last 2 days every 10 minutes), marks them paid and emails the receipt. For a longer one-off look-back, run `npm run payments:reconcile -- <days>`. Applicants get an email receipt.

Set `SMTP_*`, `MAIL_FROM` and `RAZORPAY_*` in `.env` (see `.env.example`).

## Internship payment files

Applications made before online payment have a payment screenshot or PDF receipt instead of a Razorpay payment. New applications don't upload files. These older files are stored on disk in `backend/uploads/internships` (set an absolute `INTERNSHIP_UPLOAD_DIR` for a persistent volume; back it up with PostgreSQL), named with random UUIDs, and served only to signed-in admins at `/api/admin/internship-files/`. Deleting an application removes its file. The oldest applications keep their existing Cloudinary URLs.

## Project enquiries and client briefs

The project enquiry form (`POST /api/requirements`) can include up to 5 drawings (JPG, PNG, WebP, PDF or DWG), 5 site photos and 5 reference images (JPG, PNG or WebP), up to 10 MB each. Images are validated and re-encoded to WebP; PDFs and DWG drawings are checked by their file header and stored as-is. Files are stored in `backend/uploads/requirements` (set an absolute `REQUIREMENT_UPLOAD_DIR` for a persistent volume; back it up with PostgreSQL) and served only to signed-in admins at `/api/admin/requirement-files/`. Admins read and delete enquiries and the other form submissions on the **Enquiries** page.

For a client who has signed on, create a brief on the **Client briefs** page and share its private link (`/brief/<token>`). The client fills it in once and can attach the same kinds of files; reopening the brief lets them send it again, replacing the earlier files. The link is the only credential, so share it only with that client.

## Design follow-up

Once a client has sent their brief, the brief on the **Client briefs** page gets a second private link, `/follow-up/<token>`. The admin decides when to send it: **Copy link** to share it any way, or **Email link** to email it to the address the client gave in the brief (needs the `SMTP_*` settings). The page first shows the client what they sent in their brief, so they can check it; **Proceed** then asks which kinds of work they need, the techniques they prefer for each (several are allowed, or "Not sure yet" to ask for advice) and an optional note. The answers appear on the brief. They're accepted once; **Allow follow-up resubmission** lets the client send them again with the same link. Deleting the brief ends both links.

Admins edit the questions on the **Design follow-up** page: sections (kinds of work, such as Roof system) and the options in each (techniques), each with a title, a short summary and an optional picture. They can be added, edited, reordered and deleted, up to 30 sections and 30 options per section. The six starting sections are added once, the first time the server starts with this feature, and aren't re-added if deleted. Answers keep the titles they were sent with, so later edits and deletions don't change answers already received. If the questions change while a client is filling them in, the client is asked to check their choices again.

Pictures accept the same files as team photos and are converted to WebP (maximum 1200 × 1200) in `backend/uploads/followup`, served at `/api/followup-images/`. Set an absolute `FOLLOWUP_UPLOAD_DIR` for a persistent volume; back it up with PostgreSQL. Run `npm run test:followup` for isolated database and file-storage checks; it never sends email.

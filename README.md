# Zhong Ai Yi Sheng | Postpartum Care Booking System

A responsive appointment booking application for Zhong Ai Yi Sheng Postpartum Care Center. The frontend and backend are written in TypeScript, using React, Node.js, Express, and PostgreSQL.

## Project Showcase

Four screenshots captured on December 1, 2026, showing the customer booking flow and administrator scheduling tools.

### Brand Homepage

A soft pink visual identity with a clear introduction and an assessment booking call to action.

![Brand Homepage](docs/screenshots/01-home.png)

### Customer Booking

Customers choose an available date and time for the default complimentary 90-minute assessment.

![Customer Booking](docs/screenshots/02-booking.png)

### Admin Availability Management

Administrators confirm the default 10:00–19:00 week or configure multiple availability windows for each day.

![Admin Availability Management](docs/screenshots/03-availability.png)

### Weekly Appointment Calendar

A visual weekly calendar distinguishes available and booked appointments. Administrators can reschedule bookings and update the calendar.

![Weekly Appointment Calendar](docs/screenshots/04-calendar.png)

## Technology

| Layer | Technology |
| --- | --- |
| Frontend | React + TypeScript + Vite |
| Backend | Node.js 22 + Express 5 + TypeScript |
| Database | PostgreSQL 16+ (`pg` driver, versioned SQL migrations) |
| Deployment | Standard Node.js host or Docker; any compatible PostgreSQL service |

## Features

- Soft pink visual design, Chinese content, seven informational care services and Sacramento location.
- The default and only bookable service is Complimentary One-on-One Assessment, a complimentary 90-minute assessment. Customers select a date/time and enter their name and phone number without an extra service-selection step.
- All appointment times use `America/Los_Angeles`.
- Password-protected admin dashboard: confirm a default 10:00–19:00 week, set multiple availability windows per day, or mark days as closed.
- Saving a weekly schedule replaces unbooked availability while preserving existing reservations. Only complete 90-minute slots are opened.
- A visual weekly calendar shows available and booked slots. Administrators can close availability, view booking details, cancel appointments, or change a booked appointment's date and start time.
- Rescheduling retains customer information and the booking ID, refreshes the calendar, and rejects time conflicts. Cancellation removes contact details and closes the slot.
- PostgreSQL exclusion constraints and transactions prevent overlapping active slots and concurrent duplicate bookings.

## Quick start

Prerequisites: Node.js 22.13+, npm, Docker Desktop (or an existing PostgreSQL 16+ database).

```sh
npm ci
cp .env.example .env
# Edit .env: set database credentials and a long, random ADMIN_PASSWORD.
npm run db:up
npm run db:migrate
npm run dev
```

If `.env` already exists, keep it instead of copying over it. The local migration setup creates a private `.env` with generated credentials. The admin password is its `ADMIN_PASSWORD` value; it is never bundled into the frontend.

Open http://localhost:5173. The API runs on http://127.0.0.1:3001; Vite proxies `/api` without requiring cross-origin credentials. Open **Appointment Management** in the footer to create availability. No customer appointments or open slots are seeded.

The database is stored in a Docker named volume. `npm run db:down` stops it without deleting records. Do not run `docker compose down -v` unless you intend to erase the local database.

## Project layout

```text
client/src/          React UI and CSS
server/src/          Express API, validation, transactions and migrations
shared/              90-minute duration, services and time helpers
database/migrations/ Versioned PostgreSQL schema
scripts/             Legacy data import
tests/               Real PostgreSQL integration tests
compose.yaml         Local PostgreSQL service
Dockerfile           Production Node.js application image
```

## Configuration

See `.env.example`. Keep `.env` out of Git.

- `DATABASE_URL`: PostgreSQL connection URL. Managed databases can use their TLS connection parameters; do not disable certificate verification.
- `ADMIN_PASSWORD`: at least 16 characters; use a long random value. Never use a `VITE_` variable for secrets.
- `APP_ORIGINS`: comma-separated browser origins allowed to submit requests, including your production HTTPS origin.
- `NODE_ENV=production`: enables serving the built React frontend from Express and production headers.
- `HOST`, `PORT`: listening interface and port.
- `TRUST_PROXY_HOPS`: 0 by default; set the exact trusted proxy count only when behind a reverse proxy.
- `TEST_DATABASE_URL`: separate disposable database whose name ends in `_test`.

Customize presentation in `client/src/App.tsx` and `client/src/styles.css`. Shared service names and booking duration are in `shared/booking-config.ts`. The SQL schema also enforces 90-minute duration; change it through a new migration if that business rule changes.

## Verification

Create a separate test database once:

```sh
docker compose exec db createdb -U booking massage_booking_test
npm run typecheck
npm test
npm run build
```

Tests validate authorization, privacy, preset generation, closure preservation, rescheduling, date validation, cancellation, concurrent bookings and the PostgreSQL overlap constraint. Tests truncate only the isolated test database. Never configure a production database as `TEST_DATABASE_URL`.

## Production deployment

Use a Node.js service with PostgreSQL and HTTPS. Set production environment variables, then run:

```sh
npm ci
npm run build
npm run db:migrate
NODE_ENV=production HOST=0.0.0.0 npm start
```

Express serves both the React assets and API on port 3001. Configure the reverse proxy to serve the same origin. Run migrations as a release step, not on every request. Applied migration checksums are verified and modifications to existing migrations are rejected.

For Docker:

```sh
docker build -t massage-booking .
# Configure production variables in a separate, protected environment file.
docker run --rm --env-file .env.production massage-booking node dist/server/src/migrate.js
docker run -d --name massage-booking --env-file .env.production -p 3001:3001 massage-booking
```

Set `NODE_ENV=production`, `HOST=0.0.0.0`, `APP_ORIGINS=https://your-domain.example` and a reachable `DATABASE_URL` in that file. `localhost` inside a container refers to that container, not the host/database container. A fresh host requires its own PostgreSQL credentials and administrator password.

## Import existing data

The previous project is backed up separately on the desktop as `massage-booking-before-migration.tar.gz`. Existing hosted data has not been changed. The local `.data/legacy-local-slots.json`, when present, is an export of the old **local test database**, not customer data from the hosted website. It is intentionally not imported automatically.

Export the old production `slots` table as a JSON array with `id`, `date`, `time`, `available`, `name`, `phone`, `service`, `booking_id`, then run:

```sh
npm run db:migrate
npm run db:import -- /absolute/path/to/slots.json
```

Import requires an empty target table, preserves IDs and bookings, and runs in one transaction. Duplicate or overlapping 90-minute records cause a complete rollback; resolve them before retrying. Never commit data exports. Before a production cutover, temporarily stop old-system bookings, export/import the final data, validate counts and appointments, and only then switch traffic. Keep the old deployment available for rollback.

## Current deployment status

This directory is the new standalone PostgreSQL application. The existing hosted website remains on its previous deployment until a Node.js/PostgreSQL host is configured and a deliberate cutover is performed. It is not silently replaced by this local rewrite.

## Backup and privacy

Back up PostgreSQL with `pg_dump` and test restores. Do not commit database files, exports, passwords or customer contact details. API responses containing private information use `Cache-Control: no-store`. Admin endpoints require authentication; public availability responses do not include names or phone numbers. Failed password attempts and booking requests are rate-limited per process; a multi-instance deployment should use a shared rate-limit store.

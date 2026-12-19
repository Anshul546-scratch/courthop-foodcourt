# ShopHop — Mall & Food Court Multi-Outlet Ordering Platform

A full-stack monorepo enabling mall visitors to explore food court outlets with multi-dimensional filters, place **multi-outlet orders in one checkout**, pay through a pluggable sandbox payment adapter, and route split sub-orders live to each outlet's **Order Book (KDS)**.

## Workspaces
- `packages/shared`: Shared TypeScript types, multi-filter logic, cart grouping/pricing, and typed REST/SSE client.
- `apps/api`: Node.js 22 + Express + `node:sqlite` + SSE real-time hub (`http://localhost:4000`).
- `apps/web`: Next.js customer home (`/`), ordering explorer (`/order`), OTP login/profile, Live Order Tracker (`/orders/[orderId]`), Vendor Order Book (`/vendor`), and Admin Dashboard (`/admin`) (`http://localhost:3000`).
- `apps/mobile`: React Native / Expo customer mobile app.

## Local Quick Start

1. Install dependencies from the repository root (requires **Node.js 22+**):
   ```powershell
   npm.cmd install
   npm.cmd run build:shared
   ```
2. Run backend API and Next.js web app in two terminals:
   ```powershell
   npm.cmd run dev:api
   npm.cmd run dev:web
   ```
3. Open:
   - ShopHop home: `http://localhost:3000`
   - Place an order: `http://localhost:3000/order`
   - Customer OTP login: `http://localhost:3000/customer/login`
   - Vendor sign-in / application: `http://localhost:3000/vendor/login` and `/vendor/apply`
   - Admin application approvals: `http://localhost:3000/admin/login`
   - Vendor dashboard / order book: `http://localhost:3000/vendor`
4. Run the Expo mobile app:
   ```powershell
   npm.cmd run dev:mobile
   ```

## Deploy to Render.com (One-Click Blueprint)

This repository includes a `render.yaml` Blueprint and `.node-version` (`22.16.0`) configured for Render's **Free** tier:

1. Push this project folder to a GitHub repository.
2. In the [Render Dashboard](https://dashboard.render.com), click **New +** -> **Blueprint**.
3. Connect your GitHub repository — Render reads `render.yaml` and provisions both services automatically:
   - `foodcourt-api` (`apps/api`, Node 22.16.0, health check `/health`)
   - `foodcourt-web` (`apps/web`, automatically wired to `foodcourt-api` via `API_HOST`)
4. Once both services finish deploying, open your `foodcourt-web` URL for the storefront and `/vendor/login` for approved vendor accounts.

## Vendor onboarding test

1. A vendor applies at `/vendor/apply` with an outlet login ID and password, outlet address, pincode, cuisines, and contact details.
2. Available food courts are listed by pincode. If none match, the vendor can request a new food court as part of the application.
3. Configure `SHOPHOP_ADMIN_LOGIN_ID` and `SHOPHOP_ADMIN_PASSWORD` in the API service's Render environment, then sign in at `/admin/login` to approve or reject applications.
4. The vendor can sign in immediately to view the pending application. Approval creates the outlet; signing in again opens the vendor dashboard. The vendor can then add menu items and prices at `/vendor/menu`; the outlet remains closed until it goes live.

Passwords are stored as salted hashes and vendor/admin API sessions expire after 12 hours. The admin credentials must be set outside source control. This test setup uses local SQLite on Render's ephemeral filesystem; applications and outlets may be lost when the service restarts or redeploys. Configure a persistent disk or managed database before relying on this data.

Customer sign-in uses provider-backed one-time codes. Configure `SHOPHOP_OTP_SECRET` and either SendGrid (`SHOPHOP_EMAIL_API_KEY`, `SHOPHOP_EMAIL_FROM`) or Twilio (`SHOPHOP_SMS_ACCOUNT_SID`, `SHOPHOP_SMS_AUTH_TOKEN`, `SHOPHOP_SMS_FROM`) in the API environment before enabling customer login. Email/mobile checkout requires a verified customer session. OTP delivery is not simulated in development; missing provider credentials are reported as a configuration error.

For local testing only, set `SHOPHOP_OTP_TEST_MODE=true` with `NODE_ENV` other than `production`; the verification code is then fixed to `123456` and no email/SMS is sent. Never enable this mode in production. In Render, configure the OTP provider credentials and `SHOPHOP_OTP_SECRET` as API environment variables. Map coordinates are stored per food court; seeded prototype locations are approximate, and new food courts can provide coordinates during application. Uploaded menu photos are written under `SHOPHOP_UPLOADS_DIR` (default `uploads/`); use persistent storage for deployed images because the free Render filesystem is ephemeral.

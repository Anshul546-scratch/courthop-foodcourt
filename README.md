# ShopHop — Mall & Food Court Multi-Outlet Ordering Platform

A full-stack monorepo enabling mall visitors to explore food court outlets with multi-dimensional filters, place **multi-outlet orders in one checkout**, pay through a pluggable sandbox payment adapter, and route split sub-orders live to each outlet's **Order Book (KDS)**.

## Workspaces
- `packages/shared`: Shared TypeScript types, multi-filter logic, cart grouping/pricing, and typed REST/SSE client.
- `apps/api`: Node.js 22 + Express + `node:sqlite` + SSE real-time hub (`http://localhost:4000`).
- `apps/web`: Next.js App Router storefront (`/`), Live Order Tracker (`/orders/[orderId]`), and Vendor Order Book (`/vendor`) (`http://localhost:3000`).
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
   - Customer Web Storefront: `http://localhost:3000`
   - Vendor sign-in: `http://localhost:3000/vendor/login` (demo code: `123456`; authentication is simulated)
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
4. Once both services finish deploying, open your `foodcourt-web` URL (`https://foodcourt-web.onrender.com`) and `/vendor` for the live Outlet Order Book.

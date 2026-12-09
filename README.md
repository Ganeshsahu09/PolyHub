# PolyHub

PolyHub is a 3D printing marketplace for Buyers, Designers, Printer Owners and Admins. It runs a database-backed catalogue, interactive 3D previews, printer-specific INR quotations and the full manufacturing and delivery workflow. The local demonstration uses clearly marked simulated payments.

## Project layout

| Path | Purpose |
| --- | --- |
| `apps/web` | React, Vite and Tailwind app. Product detail pages use Three.js for previews. |
| `apps/api` | NestJS API, Prisma schema and migrations, authentication, manufacturing and administration. |
| `apps/ml` | Optional Python service for STL geometry extraction and legacy LightGBM estimates. |
| `docker-compose.yml` | Local PostgreSQL, Redis, RustFS and Adminer. The Compose service named `minio` runs RustFS. |

## Run an existing local installation

Use Node.js 22, npm, and Docker Desktop with the Compose v2 plugin. Use the full project snapshot, including migrations, the npm lockfile and WebP landing assets. Keep the existing API `.env`, local volumes, bucket and demo enablement settings when moving or restoring an existing installation.

| Service | Default local endpoint |
| --- | --- |
| Web | `http://localhost:5174` |
| API and health | `http://localhost:4000` and `/health` |
| PostgreSQL | `localhost:5432` |
| RustFS API and console | `http://localhost:9000` and `http://localhost:9001` |
| Redis | `localhost:6379` |
| Adminer | `http://localhost:8080` |
| Prisma Studio, when started | `http://localhost:5556` |
| Optional ML service | `http://localhost:8000` |

From the repository root, start the PolyHub containers. Use `docker compose ps` to check their state, and wait for PostgreSQL and RustFS to accept connections.

```powershell
docker compose up -d
docker compose ps
```

For a new working copy, install the workspace lockfile and generate Prisma Client. If dependencies are already installed and current, only regenerate Prisma Client when the schema or dependency installation changes.

```powershell
npm ci
npm run prisma:generate --workspace apps/api
npm exec --workspace apps/api -- prisma migrate status
```

Use [`apps/api/.env.example`](apps/api/.env.example) to set up a new local API `.env` without sharing credentials. Set a strong `JWT_SECRET` and keep `DATABASE_URL` and RustFS credentials consistent with the local services. Create the private `AWS_S3_BUCKET` in RustFS if provisioning a new instance. For an existing instance, retain the bucket and its CORS policy for the configured frontend origin. The optional web variable in [`apps/web/.env.example`](apps/web/.env.example) overrides the API URL. `WEB_ORIGIN` must match the browser origin, including the frontend port. Vite reserves port 5174 by default and reports an error if it is occupied.

For an empty local PostgreSQL database, apply the tracked migrations using the command below after confirming `DATABASE_URL` points to the intended database. On an existing database, check migration status first. Verify a backup and rehearse new migrations in a separate database before applying them.

```powershell
npm exec --workspace apps/api -- prisma migrate deploy
```

Start the API and web from separate terminals at the repository root.

```powershell
npm run dev:api
npm run dev:web
```

Open the web URL and check that the catalogue loads. `GET /health` confirms API liveness. A working catalogue and preview also require PostgreSQL and RustFS. Prisma Studio is optional and can be started with `npm run prisma:studio --workspace apps/api -- --port 5556`.

For genuine registrations, configure the backend mail provider and perform the Admin-first verification rollout in the [account onboarding runbook](apps/api/ONBOARDING.md). The legacy demonstration stays separate until the approved catalogue cutover.

## Demo walkthrough

Use the locally provisioned Phase 7 accounts from the protected account handoff. Sign in to Admin with your existing Admin account. For a new installation with zero administrators, run `npm run admin:bootstrap --workspace apps/api` in a private interactive terminal and follow the prompts. The script hashes the password and records an audit event. Store local credentials outside the repository.

1. **Buyer.** Explore Marketplace, open “Ridge Angled Phone Stand” and try the interactive preview. Sign in as a demo Buyer. Use PLA, one piece, 100% scale, 20% infill and 0.20 mm layer height. Use the sample Mumbai address and its delivery coordinates as provided by the demo checkout. Compare printers and accept a quote. Simulate payment, then assign the quoted printer from My Orders.
2. **Printer Owner.** Sign in with the account for the selected demo printer. Accept the job, start printing, complete the print, pass inspection, package and dispatch with a clearly fictional courier and tracking reference. The shipping-address action becomes available during packaging. Confirm delivery from the Buyer account.
3. **Designer.** Open Sales & Orders for the selected model’s owner and inspect its order milestones. Change royalties only on isolated test listings during rehearsal. Sale rows show the current accepted quote, including replacements. Recorded allocations and original receipts retain their historical amounts.
4. **Admin.** Inspect the order, original quote, payment and manufacturing history. Use the seeded verification queue and disputed orders to show the workflows. Use separate test records to demonstrate suspension, moderation or commission changes so the presentation inventory stays intact.

For a negative-path rehearsal on a test order, try to skip inspection, attempt a job action as another printer, or request quote settings with no matching measurements. A delivered test order remains ineligible for public customer reviews. Test payments require loopback, a development API and explicit test/demo enablement. No money or shipment is generated by the demonstration.

The demo importer, separately guarded cleanup, printer specification sources, STL provenance and pricing assumptions are documented in the [Phase 7 runbook](apps/api/scripts/demo/README.md). Use it for a new or isolated local import with its verified backup prerequisites. On the existing demo installation, verify inventory before importing again. The 28 files in the [export manifest](apps/web/public/models/manifest.json) are verified local copies. Product URLs continue to use the original RustFS objects.

## Quote behavior and current limits

- The server prices material, supports, waste, electricity, machine time, active labour, designer royalty, commission and delivery in paise. The catalogue’s design price is separate from the finished-print quote. Measurements must match the exact selected printer, material, layer height, infill and scale.
- `Quote Required` indicates missing inputs or a printer that cannot fulfil the settings. Demo measurements are geometry estimates for known settings. New or differently scaled models need measurements recorded by a Printer Owner. The optional STL worker can extract geometry and does not generate the reviewed per-setting quote inputs.
- An approved replacement becomes the current fulfilment quote. Buyer and Designer order history and Admin order lists show that total. The original quote and simulated receipt are retained. Any simulated credit or additional charge is recorded separately as the replacement adjustment.
- Delivery coordinates, courier information and Buyer confirmation are manual. Admin dispute decisions are recorded recommendations. AI Design is marked “Coming soon”. Live payments, payouts, provider notifications, live courier integration and public hosting are deferred.

## Verification and recovery

```powershell
npm test --workspace apps/api -- --runInBand
npm exec --workspace apps/api -- tsc -p tsconfig.json --noEmit --incremental false
npm run lint --workspace apps/web
npm run build --workspace apps/web
```

Run state-changing smoke journeys in a disposable test environment. Preserve a matching PostgreSQL dump and RustFS object copy before schema or dataset changes. Verify dump and file hashes, restore to isolated targets and compare migration history, row counts and object references. A source snapshot alone does not contain the database, storage volumes, local credentials or demo marker.

See [frontend notes](apps/web/README.md) for the approved landing implementation, viewer behavior and visual verification checkpoints.

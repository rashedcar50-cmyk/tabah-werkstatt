# Tabah Werkstatt architecture

This map covers the source at `764cdf2`. It describes repository behavior. The deployed schema, function versions and hosting settings have not been inspected.

## Browser entry and state

`index.html` loads classic scripts in order. Follow its script tags when tracing dependencies. The active application shell is `js/app.js`. `js/main.js` is deprecated. `js/config.js` sets up the shared WP object, pages and hooks. Root `i18n.js` provides translations. Some modules also select their own German and Arabic strings.

1. `core.js` opens IndexedDB database `baymeister_v1`, object store `state`. The keys `db` and `revision` hold a complete snapshot and its write revision. The first migration can copy legacy localStorage. Writes check the revision inside a transaction. A stale writer can fail. The bounded localStorage fallback is available before migration.
2. `app.js` waits for storageReady, then boot handles confirmation, recovery, registration or login. Session state selects the user, company and page. render builds navigation and page dispatches to built-in functions and WP.pages. See roleCan in `lookup.js` and the workshop section controls in `workshop-features.js`.
3. companyRows scopes local lists by companyId. rowById builds per-list indexes. save invalidates these caches immediately and normally delays persistence by 80 ms. Await save(true) when the storage result matters. Cross-tab updates use BroadcastChannel and snapshot merging.
4. `cloud.js` handles shared business rows and sync conflicts. `doc-sync.js` handles separate documents including old invoices. Local persistence alone gives no proof of server acceptance. Database grants, row-level policies and function authorization enforce access independently of the menu.

## Module map

Names below are relative to `js/` with the .js suffix omitted. Several pages still live in app.

| Area | Sources to follow |
| --- | --- |
| Identity and administration | auth, company-check, workshop-settings, workshops-admin, workshop-features, staff, team, leave, activity |
| Navigation, window recovery and maintenance | app, fenster, fenster-merk, update, diagnostics, backup, quality, lookup, config, core, cloud, doc-sync |
| Customers, workshop jobs and parts | customers, repairs, engine, reifenlager, teile-katalog, pl24-import, autosiastik, app (appointments and inventory) |
| Capture and vehicle documents | camera, ocr, scan-clean, schein-engine, schein-wizard, important-info |
| Billing | invoice-edit, invoice-drafts, invoice-lifecycle, numbering, payments, invoice-print, logo-invoice-data, print, e-invoice, old-invoices |
| Purchasing and accounting | invoice-receive, purchases, expenses, cash, fiscal, tax-book, tax-export, advisor-pack |
| Shop integration | teiltool-bridge, teiltool-import, teiltool-konto, teiltool-belege, shop-admin, shop-docs, supplier-orders |
| Assistant | werkstatt-ai and maxi-* modules for file planning, actions, controls, diagnosis, live interaction, logs, plans, sources, vehicle papers, parts, text and voice |

The vendor directory contains Supabase and QR code scripts with licenses. See plugins/example.js for an extension example. The root service worker and update.js govern cached assets and checks for new versions.

## Workshop creation

The registration button or `?register=1` opens registerScreen. CloudAuth.registerWorkshop invokes workshop-signup. In its index.ts, a new Auth identity gets workshop metadata. The function inserts an active manager in company_memberships, inserts workshop_access and calls setPin. Failure paths attempt cleanup. A response without new identities returns generic success and grants no membership. Migration 0018 defines the ten-day trial. The browser handles the confirmation link through confirmSignup. applyCloudMemberships in core.js builds the local company selection from memberships and metadata. company-check.js displays trial and profile information and can block access.

For billing, invoiceDesigner collects lines and validates quantities. Preview, draft and issue follow separate paths. Issuing a new unnumbered invoice calls reserveInvoiceNumber. Without a confirmed number the editor stores a draft. See numbering.js for RPC handling and invoice-lifecycle.js for cancellation rules. Historical documents in oldInvoices have a separate viewer.

## Supabase

Each function below has an entry point under `supabase/functions/<name>/index.ts`. Shared helpers live in _shared.

| Responsibility | Edge Functions |
| --- | --- |
| Registration, sign-in, verification and administration | workshop-signup, pin-auth, workshop-verify, workshop-admin, workshop-staff |
| Capture and filing | vehicle-ocr, schein-ocr, expense-ocr, purchase-ocr, autosiastik-scan, archiv-ablage |
| Fiscal operations and assistant | fiscal, werkstatt-ai, maxi-voice |

Check each entry point for its authentication and environment requirements. supabase/config.toml explicitly enables JWT verification for werkstatt-ai and maxi-voice. Function deployment is separate from applying SQL.

### Fresh schema

Use an empty Supabase application schema with Auth, Storage, platform roles and an owner permitted to create objects and policies. Follow [the migration notes](supabase/migrations/README.md). Apply the 56 numbered SQL files in ascending order from 0001_workshop_tables through 0056_work_rules. Run each once, stop on the first failure and record the last committed file. One way to feed a configured **disposable** project to psql is the following loop. Check the target connection before running it.

```sh
for migration in supabase/migrations/[0-9][0-9][0-9][0-9]_*.sql; do
  psql -X -v ON_ERROR_STOP=1 -f "$migration" || break
  printf 'Applied %s\n' "$migration"
done
```

The early files establish workshop tables, membership, numbering, cash, backups, profiles and storage. Later files add controls for issued invoices, signup, historical invoices (0051), tyres (0053–0054), leave and work rules. The chain does not create an owner account. Exclude root supabase-schema.sql, repair scripts and rollbacks. Compare an existing installation against the migrations before selecting pending changes. This loop was reviewed against the file layout only. No database was provisioned.

## Verification

[Tests workflow](.github/workflows/tests.yml) runs for pull requests and pushes to main with read-only repository access.

- **node** runs `node tests/run.js` on Node 22. The tests directory includes fake IndexedDB, Supabase and XML implementations.
- **kosit** generates XML with tools/einvoice-samples.js and checks the samples with the KoSIT validator.
- **werkstatt-ai-mock** runs Node contracts, the PR diff scan on pull requests, Deno checks, lint and tests, isolated database and TLS scripts, then Playwright scripts against Chrome. The exact commands and temporary tool versions are in the workflow.

A passing local Node run covers only the first job. Delivery of signup mail, external integrations, production access policies and live fiscal behavior were not exercised for this document.

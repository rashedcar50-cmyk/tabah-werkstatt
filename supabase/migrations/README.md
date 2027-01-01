# Tabah Werkstatt schema for a fresh Supabase project

Use the numbered SQL files here in ascending order, once per empty application schema. Each file has its own transaction. Stop on the first failure. Record the last committed file. Existing installations need a separate schema comparison before adopting this baseline. Do not replay the chain on production.

Supabase supplies PostgreSQL, the public schema, auth.users, auth.uid(), the anon and authenticated roles, storage.buckets, storage.objects with RLS, and storage.foldername(). The migration owner needs privileges to create application objects and manage bucket policies. The security-definer functions require their owner to retain access to the underlying tables. A bare PostgreSQL installation lacks those platform dependencies.

No workshop, membership, user or sample rows are seeded. Existing membership provisioning scripts, legacy repair scripts, rollbacks and the superseded root supabase-schema.sql are outside the chain.

## Order and dependencies

| File | Inputs and effects |
| --- | --- |
| 0001_workshop_tables.sql | Creates companies, memberships and the eight sync tables. Applies the final text company IDs from company-id-type-fix, repair photos from cloud-sync-fix and staff actor columns at creation. Enables RLS before allowing application writes. |
| 0002_membership_and_staff.sql | Uses 0001 memberships for role lookup, directory, scoped access and actor triggers. Folds staff, accountant and the final activity permission matrix into one definition. |
| 0003_numbering.sql | Uses 0001 invoices and 0002 billing authorization for the integrity counters, request IDs, numbering and cancellation RPCs. The two counter tables are RPC-only. |
| 0004_cash.sql | Uses 0001 memberships and 0002 roles. Cash entries and closings have select and insert grants only for authenticated clients. |
| 0005_workshop_backups.sql | Uses 0001 memberships and 0002 admin access. Includes the retention trigger. |
| 0006_workshop_profiles.sql | Uses 0001 memberships and 0002 profile read and admin write permissions. |
| 0007_private_storage.sql | Combines workshop-receipts, integrity backup files and accountant folder rules. Requires Storage and 0001–0002. |
| 0008_activity.sql | Creates the activity log, employees and time entries. Attaches explicit triggers to existing targets from 0001, 0004, 0006 and this file, using 0002 staff helpers. |
| 0009_vehicle_factory_data.sql | Adds the vehicle-factory-data JSONB field to 0001 vehicles. |
| 0010_issued_invoices.sql | Protects 0001 invoices. The 0003 cancellation RPC uses permitted marks and a separate insert. Only ../rollback/issued-invoices.sql reverses this step. It removes the protection and leaves records untouched. |
| 0011_mark_issued_invoice.sql | Requires 0001 invoices and the 0002 billing helper. The RPC accepts the 0010 mark list and updates existing metadata in place. |
| 0012_original_invoices.sql | Requires 0001 purchases and expenses plus the 0007 receipts bucket. Adds separate original_invoice JSONB references and allows application/xml alongside existing MIME types. |
| 0013_consume_repair_stock.sql | Requires 0001 repairs.parts (JSON array in text), inventory.qty, inventory.updated_at and 0002 workshop and stock RLS rights. Install before enabling the updated stock controls. The invoker RPC locks the repair and stock rows. A trigger rejects updates that discard booked part occurrences. |
| 0014_invoice_originals.sql | Requires 0001, 0002, 0012. Guard on purchases with an original document, table issued_invoice_xml (one frozen XML per invoice number). Applied to production 13.12.2026. |
| 0015_server_cash_payments.sql | Requires 0001..0014. Cash registers, cash operations, fiscal transactions, payment ledger and the wp_cash_* / wp_post_payment RPCs. One atomic cutover, back up first. Applied to production 13.12.2026. |
| 0016_fiskaly.sql | Requires 0015. fiscal_config, fiscal_clients, schema wp_edge (keep it out of the exposed schemas). Applied to production 13.12.2026. |
| 0017_expense_originals.sql | Requires 0012 and 0014. Same original-document guard for expenses. Not applied yet. |
| 0021_archive_intake.sql | Requires 0001 and 0020. Ticket table and three owner/service functions for the Edge Function archiv-ablage (adding archive files without the app). Applied to WerkPilot-TEST and production 20.12.2026 (owner approved). No foreign key: production companies.id is bigint, the workshop key is the text id of company_memberships. |
| 0022_ic_order_tickets.sql | Inter Cars direct order: one-time tickets (vorschau / bestellung) issued only by the database owner; the server takes a ticket once and records the result (fahrzeugsuche/icbestellung.py in teiltool-intercars-sync). Applied to WerkPilot-TEST 20.12.2026; production only after the owner approves. |
| 0023_workshop_features.sql | Sections per workshop (owner 20.12.2026): which program sections a workshop sees; no row = every section. Written only by workshop-admin (platform owner); members read their own row. |
| 0024_pin_login.sql | User name + short password (owner 20.12.2026): `login_names`, `pin_hashes`, `login_attempts` and a pepper in `private.pin_secret`; nothing readable by the app. The function `pin-auth` checks the short password (5 wrong tries lock a name 15 minutes) and hands out a long derived auth password. |
| 0025_saved_logins.sql | The owner's copy of each workshop's access (owner 21.12.2026): `workshop_saved_logins` (user name, password encrypted by `workshop-admin` with AES-GCM, e-mail it was sent to). Only `workshop-admin` reads it (action `saved`); «Senden» puts exactly this access back and mails it again. |
| 0026_werkstatt_ai_mock.sql | Werkstatt AI mock ledger and quota functions. Disabled by default. No provider calls. |
| 0027_werkstatt_ai_rpc.sql | Mock-only signed RPC. Requires pgcrypto in extensions and a new constrained role. Empty signer fails closed. See [contract](../../docs/werkstatt-ai-rpc.md). |
| 0028_werkstatt_ai_identity.sql | PostgREST identity binding and effective ACL checks. PostgreSQL 16+, same migration administrator, WAI off. |
| 0029_werkstatt_ai_limits.sql | Limits shared by all workers (admissions per 60 s, open reservations, live nonces per actor) in one private `capacity` row, and bounded cleanup of expired nonces and stale throttle rows for every actor. No default row: without it nothing new is admitted. Same migration administrator as 0028, WAI off. |
| 0030_werkstatt_ai_invariants.sql | Command-specific policies with a pinned set, atomic nonce ceiling, settlement independent of capacity, reservation ceiling across periods, no writes while disabled, limit changes ordered after all running calls, operator routine `maintain`. Run after 0029, same administrator, WAI off. No row, key or schedule is created. |
| 0057_workshop_orders.sql | Applied to WerkPilot-TEST and production 01.01.2027 (owner approved). Parts orders of workshops in our own database instead of the shop (owner 01.01.2027): `tt_accounts`, `tt_orders`, `tt_order_lines`, `tt_line_sources` (supplier and purchase price, owner only), `tt_payments`. No table grants, only functions; orders need the signature of the Teiltool server (`private.tt_order_secret`, empty = no orders). Tested by tests/ws-orders-db.sh. Way back: ../rollback/0057_workshop_orders_rollback.sql, refuses once orders or payments exist. |
| 0058_workshop_orders_net.sql | Requires 0057, no stored order. Net line prices with the VAT on the sum per rate, like the invoices of the program; `tt_owner_key_set` for the signing key. Applied to WerkPilot-TEST and production 01.01.2027 (owner approved). |

## Upgrading an existing workshop

The guard and RPC are separate for rollout. On an existing schema with the required tables and billing helper, make the RPC available before enabling the guard and ensure that deployed clients can use it. A client seeing an unavailable RPC falls back to the old full-row update, which can fail against 0010. Permission and network failures never activate the fallback. A server draft is finalized with a conditional full update that checks draft status again at write time.

Original document storage requires 0012. Keep the existing private bucket policies and file size limit. Each original_invoice holds the storage reference, MIME type and SHA-256 of the entire file. A PDF is preserved in full even though its XML attachment is used for prefill.

## Historical sources

The historical rls-fix-proposal relied on JWT company lists. The chain uses its workshop scoping principle with the later cloud-sync-fix active membership checks. Membership reads are limited to the caller. The directory uses an authenticated RPC. Only staff roles allowed by the final matrix can perform each operation. Explicit policies and triggers replace conditional DDL loops and staff's runtime rewriting of RPC bodies. Optional historical targets outside the client schema are omitted. No unrestricted legacy policies are installed.

## Source differences and assumptions

The supplied customer and invoice column lists and the two repair exclusions take precedence. No live catalog comparison was performed.

- The root file alters several missing base tables. Its customer patch lacks the structured name, contact, address, tax, metadata, timestamp and actor fields. Both legacy name/address and the structured fields are included.
- Its invoices use number, issued_at, repair_id, lines and other flat totals and payment fields. The chain uses invoice_number, issue_date, work_order_id, due_date, the reported monetary columns and JSONB metadata. Client lines and payment history stay in metadata. No work_orders table or foreign key is inferred from the column name.
- Repairs retain the legacy text jobs, parts and photos plus staff actors. They have neither updated_at nor metadata. They require a full pull. The other sync tables have updated_at for client timestamps.
- The legacy appointment date/time and expense amount fields differ from the current payloads. The definitions follow js/cloud.js for start_at, title, notes, metadata and expense amounts. The root vehicle text fields are retained, including customer_id. No undocumented business foreign keys or delete cascades are assumed.
- The historical type repair describes a bigint companies.id disconnected from text workshop identifiers. This fresh schema uses text for companies.id and membership/sync company_id. Membership creation does not require a separate company row. The original FK conversion and policy retirement steps are unnecessary on empty tables.
- Apart from the reported JSONB types, the column lists do not establish production types, defaults, indexes or constraints. Bigint identity record IDs, numeric amounts, date fields, UUID actors and timestamp defaults are baseline choices based on the client and historical SQL. Confirm these choices before planning an upgrade.

## Verification

Run the following offline from the repository root.

    node tests/run.js
    TZ=Europe/Berlin node tests/run.js

The review tests inspect SQL text. They discover the client tables, sync targets and RPCs, check RLS, reject unconditional policies and track public objects in statement order, including function bodies. Keep application references schema-qualified and DDL explicit. The checks cover this chain's conventions and do not compile SQL or simulate PostgreSQL permissions.

For a separately authorized disposable Supabase verification, check that a clean installation completes in order, then compare the catalog with the column lists and policies. Verify isolation between two synthetic workshops, accountant read-only billing and cash access, blocked direct counter writes and private file paths. Confirm that drafts remain editable and deletable, issued deletes fail, and changing a number, totals, lines, snapshot, company or lifecycle fails even alongside a permitted mark. Confirm a payment, refund and cancellation succeed and a repeated cancellation request returns the same result. A full client update must preserve every protected field, including metadata the client did not originate. A changed or omitted protected key should fail. Verify rollback only in the disposable environment.

For a release, run node tools/bump-version.js X.Y.Z once and rerun both test commands. It takes the current version from index.html and updates release references in index.html, sw.js and tests/run.js, including escaped regex literals. Historical comments and the recovery test's old-link version remain unchanged.

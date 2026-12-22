# Werkstatt AI signed mock ledger · HOLD

This contract supersedes the Edge database connection instructions through 25bfa93.
[Runtime observations](https://github.com/rashedcar50-cmyk/tabah-werkstatt/pull/199#issuecomment-7923505327)
did not establish exclusive CA trust or pre-login peer inspection. The local Deno 2.9.9
driver experiment cannot answer that question for the managed worker.

## Trust boundary

* The deployment operator must independently verify the staging project reference.
  Only the exact HTTPS origin built from WAI_PROJECT_REF (20 lowercase letters) and
  matching SUPABASE_URL is accepted. The only paths are GET /auth/v1/user and
  POST /rest/v1/rpc/wai_mock_v1. Normal platform chain, expiry and hostname validation
  apply. No private CA pin, redirects, cookies, DB driver, password, pool or fallback.
  Reject any environment with relaxed TLS. Platform-injected secrets and their isolation
  still need inventory before a trial. The application never reads a service key.
* Keep [gateway verification](https://supabase.com/docs/guides/functions/auth-headers)
  enabled for this function. Do not rely on gateway rejection alone. The handler
  uses the injected public application key as apikey, requires a verified GoTrue user, an authenticated
  role and matching subject. Public API keys are never user identity. PostgREST must
  independently authenticate the same bearer and supply request.jwt.claims. Local JWT tests
  simulate the gateway and GoTrue. Check deployed key types and rotation separately.
* Treat authenticated REST callers as hostile even with no Origin header. A public
  reserve/settle API would allow free settlement. One atomic SQL mock would either
  move the message and tool evaluation into SQL or lose the existing dispatch and
  uncertainty boundary. Instead the trusted Edge signs each internal step after
  validation. No client chooses a model, amount, settlement, actor or fingerprint.
  Only the Edge makes the signing decision. Compromise of its signer breaks this
  boundary and requires immediate shutdown. No signing endpoint or generic SQL.
* Use an independent random 32-byte WAI_RPC_KEY (lowercase hex), unique to the
  isolated project and distinct from the fingerprint and JWT keys. The matching
  32 bytes belong in the private singleton only. No provisioning in source or CI.
  Never log bodies, bearer headers, proofs or parameters, including in platform tracing.
  Rotation requires disabling admission, draining workers, replacing both copies
  and verifying failure with the old key. Missing or mismatched keys fail closed.
  Verify secret storage, backup and log redaction independently before provisioning.
* HMAC-SHA256 covers the exact UTF-8 envelope, version, actor, company, request ID
  (null for usage), purpose, nonce, expiry and every lease or settlement field.
  Only verified envelopes are parsed. A proof expires after 15 seconds with a
  maximum accepted horizon of 20 seconds. The unique actor/nonce is consumed
  transactionally. Expired entries are removed on the actor's next operation.
  Enforce clock synchronization. Review retention for inactive principals.
  Invalid proofs confer no access or allocation. Gateway flood limits are still required.
* Unchanged 0026 retains all charges. Apply 0027 only after reviewing pgcrypto in
  extensions, role creation and ownership transfer privileges, no conflicting role,
  no application access to private objects, no legacy runner grants, no PUBLIC schema
  creation rights and the effective ACLs including platform defaults. Keep the private
  schema outside exposed schemas. The definer has no login or BYPASSRLS, requires
  cross-tenant ledger reads for global totals and cannot change budget configuration.
  Only authenticated receives RPC execution. No quarantine endpoint. Never give the
  definer role to an application login. Local test roles exist only in disposable clusters.

## Managed platform compatibility · review before TEST

* Only SUPABASE_ANON_KEY is read for the apikey header. Accept the documented
  [publishable format](https://supabase.com/docs/guides/self-hosting/self-hosted-auth-keys)
  (22 URL-safe characters, separator, 8 checksum characters) or the legacy
  HS256 anon JWT without a subject. Local parsing filters shape and role only.
  The gateway must verify the actual key. No checksum or signature trust is
  inferred locally. Do not select a key from a map or use a secret key.
  See [key migration](https://supabase.com/docs/guides/getting-started/migrating-to-new-api-keys).
  Verify the actual injected format on the exact bootstrap without logging values.
* Keep 0026 and 0027 intact. Apply 0028 after 0027 with WAI disabled and the
  same migration administrator on PostgreSQL 16+. The private invoker helper
  and all eight policies use the [PostgREST claims setting](https://supabase.com/docs/guides/api/securing-your-api).
  Require authenticated role and a top-level UUID subject consistent with any
  legacy subject. Reject missing, malformed or conflicting identity. Never trust
  user metadata, request headers or client identity fields. SQL settings alone
  cannot authenticate a direct database session. Restrict logins and exposed
  RPCs that can set claims. The HMAC must still bind the same actor and operation.
  Existing workshop definer functions continue to use auth.uid() with their own
  privileges. The ledger owner needs neither Auth access nor membership in
  authenticated. No change to business roles or private table rights.
* 0028 replaces the existing RPC as its NOLOGIN owner. SET-only DDL authorization
  for the migration administrator and schema CREATE for the owner are revoked
  inside the transaction. No application role gets membership. Verify the PG16
  creator entry is ADMIN only, without SET or INHERIT. ADMIN allows future grants,
  so restrict and audit the migration administrator. Reject unexpected memberships,
  ineffective grants and broader column access. A failure rolls back 0028. Keep
  admission off, preserve charges and inspect the ACLs. Never grant authenticated
  to the definer to repair a failed upgrade.
* Local fixtures use a separate Auth owner and a non-superuser migration role
  without Auth grant option. They reproduce SQLSTATE 42501 at 0027, test rollback
  on a missing column privilege, and check effective ACLs and memberships after
  0028. They do not prove managed default grants, schema cache refresh, JWT
  injection or runtime compatibility. Independently verify all of those on the
  reviewed SHA before a separate trial. No temporary bootstrap or extra grants.

## Capacity and failure

Each worker admits at most 16 workflows after parsing and before starting
GoTrue. One slot covers Auth and all sequential ledger calls through settlement
and the final status read. The handler forwards cancellation to Auth and stops
waiting on abort even if the transport never settles. Late Auth success cannot
start ledger work. A slot held by an in-flight ledger operation stays occupied
through its bounded completion so uncertainty accounting still runs. A full
worker returns 503 with Retry-After 2. No automatic retries. Each fetch has a
3.5 s deadline including response body, SQL lock waits are capped at 2 s,
the caller deadline is 25 s. A late reservation can still commit. Known
pre-dispatch cancellation attempts signed zero settlement. Unknown outcomes
retain full charges. If a response is lost, check status using the same ID.
Never resend as a new turn or infer absence from a timeout. Only operator
quarantine with independent worker-death evidence may recover an orphan.

SQL counts 40 admitted endpoint attempts per actor per 60 seconds including
denials, polls and repeats. Each subsequent operation needs a separate server
proof. Budget reads take no exclusive budget lock. Reservation prechecks access,
locks global then tenant and repeats checks under READ COMMITTED. SQL checks
the mock tariff and model-specific maximum, rolling user rate, active limits,
both monetary and turn caps and Berlin period. Settlement only moves the actor's
own reserved row once. Revocation prevents new work while accounting remains possible.

## Limits outside the worker · required before TEST

* With W active isolates the handler admits up to 16 × W workflows. This gives
  no request-rate limit, fairness or guarantee that downstream work stops on
  cancellation. It excludes gateway verification and inbound body processing.
  Establish a hard worker ceiling, per-source and aggregate burst, sustained
  rate, body, concurrency and timeout limits at ingress. Measure Auth, REST pool
  and SQL headroom with other workloads accounted for. Bound each route within
  its verified allocation including cancellations, cold starts and recovery.
  Do not assume a safe W or raise shared limits to pass a load test.
* Direct REST calls never enter this worker. Anonymous callers lack execution
  rights, but gateway parsing and JWT checks still cost work. An authenticated
  caller can force REST and SQL work before a valid proof exists. Even a rejected
  MAC can require a signer lookup and HMAC. The SQL envelope limit applies after
  HTTP parsing. The 40-call throttle counts signed admissions only. Require
  independent limits before JWT verification and per verified actor before RPC,
  including direct REST and batch requests. Verify bounded rejection, recovery
  and no ledger changes at both paths. If enforcement is unavailable, keep HOLD.
* 0029 adds one private row `werkstatt_ai_private.capacity`, written by the
  migration administrator only. `admit_cap` bounds signed admissions per 60
  seconds over all actors and workers, `reserved_cap` bounds open reservations
  over all workshops and accounting periods, `proof_cap` bounds live nonces per
  actor without settlements. The RPC enforces them in the transaction. Since 0030
  one transaction lock orders reservations, then the global and tenant budget
  rows follow. The capacity row lock orders admissions only. Every operation
  except settlement holds a shared lock on the capacity table from its first read
  until it ends. A change of the limits takes the exclusive lock, so it commits
  only after all running calls and applies to every later one. Existing
  reservations stay and count.
  A full shared window or ceiling returns LIMIT. There is no default row and no
  automatic tuning. Choose the three numbers from measured Auth, REST pool and
  SQL headroom. These limits act after the gateway, the JWT check and the MAC.
  They do not replace ingress limits, and one hot row serializes admissions by
  design. Any verified actor consumes the shared window, up to 40 per minute each.
* Disabled contract: without the capacity row every valid operation except
  settlement returns DISABLED (HTTP 503) before any write. No nonce, throttle or
  ledger row is stored and nothing is swept. Invalid proofs still return invalid.
  The boundary is the commit that removes the row. Calls that read the limits
  before it finish normally and may write, and the removal waits for them. After
  that commit exactly one write remains possible: the settlement of an existing
  own reservation. It changes `state`, `actual` and `finished_at` of that ledger
  row once and stores one nonce with slot 0. A settlement without a transition
  writes nothing. Operator commands are outside this contract.
* Settlement never waits for the capacity row, a nonce slot or the reservation
  lock and is not counted against `proof_cap`. It stores a nonce only for a real
  transition of the actor's own reserved row, so its rows are bounded by that
  actor's reservations. It can still wait up to two seconds for its own ledger row.
* The proof table retains actor UUID, nonce, expiry and slot. Expiry ends
  validity, not storage. The definer can delete only nonces expired for more than
  one minute and throttle rows whose window started more than a day ago, for its
  own actor as well. 0030 pins the complete policy set, because permissive rules
  combine with OR. Verified calls sweep at most 200 rows per table, one sweeper at
  a time, skipping throttle rows in use.

### Changing or removing the limits

1. Stop: `delete from werkstatt_ai_private.capacity`. It waits at most 1.5
   seconds for running calls, otherwise it fails with 55P03 and changes nothing.
   Repeat it. Keep the transaction short, because new calls wait behind it and
   give up after two seconds.
2. Drain: a nonce lives at most 20 seconds. Open reservations settle or need
   `quarantine_reserved`. `maintain` reports them as `reserved`.
3. Start: insert the new row. A `proof_cap` below the slot of a live nonce is
   refused with 55000, in place as well. Raising a limit needs no drain.

Upgrade from 0029: 0030 takes exclusive locks on the three tables, waits at most
five seconds and otherwise rolls back. Live nonces keep their replay protection
and take slots. If they exceed `proof_cap` the migration refuses, stop callers and
repeat after 20 seconds. A 0029 call still waiting at that moment fails as a whole
without a write. If it was a settlement, its reservation stays open with the full
charge until it is settled again or quarantined.

### Retention without traffic

Sweeping by callers gives no deadline. `werkstatt_ai_private.maintain(batch)` does
the same cleanup without callers, 1 to 10000 rows per table and call, and never
changes the ledger. `lock_timeout` limits each single wait for a lock to five
seconds. It does not limit the total runtime. The caller sets that with
`statement_timeout` before the call, for example 60 seconds. Only the migration
administrator can run it. No schedule is created by a migration.

| Item | Value |
| --- | --- |
| Deadline | Expired nonces gone within 24 hours, throttle rows within 48 hours after their window started |
| Run | Every 15 minutes with batch 10000, repeated while `proof_due` or `throttle_due` is above 0 |
| Alarm | `alarm` is true: a row past its deadline, a reservation open for 15 minutes, or open reservations at the ceiling. A missing run for one hour is an alarm too |
| Reaction | Stuck reservation: `quarantine_reserved` with an incident reference. Growing tables: remove the capacity row, which stops all new writes |
| Owner | Claude, delegated by the platform owner on 2026-12-22 for limits, cleanup and alarms. Claude acts only when a session runs, so the schedule in the database and an external check of `alarm` must both exist before release. The platform owner receives every alarm |
| Status | Tried on TEST and removed again. Neither job nor outside check is installed anywhere. They belong to the release |

Storage is bounded only while that run and the ingress limits are in place.

Schedule for the release, run once by the migration administrator with pg_cron.
Tried on WerkPilot-TEST on 2026-12-22, every minute instead of every 15:

```sql
select cron.schedule('wai-retention','*/15 * * * *',
  $$set statement_timeout='60s'; select werkstatt_ai_private.maintain(10000)$$);
select cron.schedule('wai-alarm','5-59/15 * * * *',
  $$set statement_timeout='60s'; select 1/(case when (werkstatt_ai_private.maintain(1)->>'alarm')::boolean then 0 else 1 end)$$);
```

`wai-alarm` fails while `alarm` is true. An alarm is therefore a failed or missing
run in `cron.job_run_details`. That table grows without its own cleanup. The check
outside the database reads both jobs and tells the platform owner. Delete run
details older than 14 days in the same check.

Pilot limits: `admit_cap` 120 (three actors at their full 40 per minute),
`reserved_cap` 8 (the limit of one workshop), `proof_cap` 320. Measured on TEST, a
`proof_cap` of 64 stopped one actor after about 32 quick reads, because each read uses
two nonces. A turn uses four. At a window change 80 admissions can fall into one
nonce lifetime, so 320 never cuts below the limit of 40 per minute. A lower value could
also refuse the status read inside a turn that is already charged. These are pilot
values for a mock, not production values.

* Require independent review of the exact deployed SHA and unchanged bootstrap,
  signing-key custody, effective role memberships and ACLs, and trace, error and
  backup redaction. Verify no JWT, capability, key or message reaches logs.
  Use only separately authorized isolated fixtures and cover every gate below.

## Independent evidence still required

| Gate | Local synthetic evidence | Open on actual isolated target |
| --- | --- | --- |
| Identity | entry.mjs checks gateway vs handler, HS256 and ES256 fixtures, four handlers | Actual JWT gateway, GoTrue, PostgREST claims, bootstrap without source substitution |
| HTTPS | tls.sh exercises Auth and RPC with fresh loopback certificates, stalled bodies and redirect trap | Both fixed-origin paths on Edge Runtime. Offline lab needs isolated name resolution and verified TLS for a synthetic project hostname. Never route a real project or add a bypass |
| SQL | db.sh replays empty 0001–0030 and forward with 0026 data on PG16 with platform stubs. proof.mjs tests direct SQL as authenticated, including forged fields and nonce races | Managed ACLs, schema cache, actual REST wire attacks, RLS, rotation, load and role isolation |
| Other TLS | exercise.mjs keeps independent positive and negative DB checks for GoTrue, PostgREST, Storage and setup | Actual clients must reject plaintext, wrong host and wrong CA before login. Edge must make no DB login under any mode |
| Lifecycle | Synthetic DE/AR, SW, CORS, lost response and quarantine races | Full PWA, worker kill, settlement recovery, six pinned services, egress denial, quotas, watchdog and cleanup |

No remote migration or live integration is part of these tests. The
[previous TEST report](https://github.com/rashedcar50-cmyk/tabah-werkstatt/pull/199#issuecomment-7923311086)
predates this route. Recheck all gates independently before any trial.

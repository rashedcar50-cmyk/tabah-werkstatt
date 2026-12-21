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
  uses the project anon JWT as apikey, requires a verified GoTrue user, an authenticated
  role and matching subject. Public API keys are never user identity. PostgREST must
  independently authenticate the same bearer and supply auth.uid(). Local JWT tests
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
* The proof table retains actor UUID, nonce and expiry. Expiry ends validity,
  not storage. Only a subsequent eligible operation by that actor purges expired
  rows. Inactive principals can leave rows indefinitely, and the throttle table
  retains its own actor row. There is no global retention bound. Before TEST,
  approve a retention period and capacity alarm. Verify a separate operator
  process can prune expired proofs in bounded indexed batches after a safe clock
  margin, including inactive users, without touching live nonces, active throttle
  windows, ledger rows or quarantined charges. No cleanup grant or job is added.
* Require independent review of the exact deployed SHA and unchanged bootstrap,
  signing-key custody, effective role memberships and ACLs, and trace, error and
  backup redaction. Verify no JWT, capability, key or message reaches logs.
  Use only separately authorized isolated fixtures and cover every gate below.

## Independent evidence still required

| Gate | Local synthetic evidence | Open on actual isolated target |
| --- | --- | --- |
| Identity | entry.mjs checks gateway vs handler, HS256 and ES256 fixtures, four handlers | Actual JWT gateway, GoTrue, PostgREST claims, bootstrap without source substitution |
| HTTPS | tls.sh exercises Auth and RPC with fresh loopback certificates, stalled bodies and redirect trap | Both fixed-origin paths on Edge Runtime. Offline lab needs isolated name resolution and verified TLS for a synthetic project hostname. Never route a real project or add a bypass |
| SQL | db.sh replays empty 0001–0027 and forward with 0026 data on PG16 with platform stubs. proof.mjs tests direct SQL as authenticated, including forged fields and nonce races | Managed ACLs, schema cache, actual REST wire attacks, RLS, rotation, load and role isolation |
| Other TLS | exercise.mjs keeps independent positive and negative DB checks for GoTrue, PostgREST, Storage and setup | Actual clients must reject plaintext, wrong host and wrong CA before login. Edge must make no DB login under any mode |
| Lifecycle | Synthetic DE/AR, SW, CORS, lost response and quarantine races | Full PWA, worker kill, settlement recovery, six pinned services, egress denial, quotas, watchdog and cleanup |

No remote migration or live integration is part of these tests. The
[previous TEST report](https://github.com/rashedcar50-cmyk/tabah-werkstatt/pull/199#issuecomment-7923311086)
predates this route. Recheck all gates independently before any trial.

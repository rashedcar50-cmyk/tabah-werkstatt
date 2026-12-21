# Werkstatt AI · Windows Remote Lab · HOLD

This package launches a read-only material and capacity check only. No live adapter, download, VM or service start exists here. The reported laptop snapshot (four threads, about 4.8 GB available RAM, 354.7 GB disk free) cannot back the proposed fixed 10 GiB guest without paging. A smaller guest has no validated working set for six services plus browser. A large free disk does not imply enforced quotas. Windows Home, an installed hypervisor component or an existing WSL distribution proves no independent guest or watchdog.

## Independent preflight after review

Use a normal, non-elevated, profile-free PowerShell session. No install or configuration changes. Do not start Docker Desktop, query its context, invoke WSL, inspect its disks or touch global settings. No remote session tokens or project credentials. If only capacity is needed, stop after this block. Only aggregate values may leave the device.

```powershell
$ErrorActionPreference = 'Stop'
$os = Get-CimInstance -ClassName Win32_OperatingSystem -Property FreePhysicalMemory
$cpu = @(Get-CimInstance -ClassName Win32_Processor -Property NumberOfLogicalProcessors,VirtualizationFirmwareEnabled,SecondLevelAddressTranslationExtensions)
$disk = Get-CimInstance -ClassName Win32_LogicalDisk -Filter "DeviceID='C:'" -Property FreeSpace,DriveType
if ($cpu.Count -ne 1 -or $disk.DriveType -ne 3) { throw 'Unknown host layout' }
$threads = [long]$cpu[0].NumberOfLogicalProcessors
$ram = [long]$os.FreePhysicalMemory * 1024
$free = [long]$disk.FreeSpace
if ($threads -lt 1 -or $ram -lt 1 -or $free -lt 1) { throw 'Missing measurement' }
[pscustomobject]@{ Threads=$threads; AvailableBytes=$ram; DiskFreeBytes=$free; Firmware=$cpu[0].VirtualizationFirmwareEnabled; SLAT=$cpu[0].SecondLevelAddressTranslationExtensions }
```

False or missing virtualization indicators require independent verification. Never enable anything here. For the offline checks only, use an already available clean, trusted, LF-preserving Git checkout and trusted Git and Node 22/24 binaries. No checkout or environment mutation on the laptop. Otherwise stop. Take the approved 40-digit SHA and launcher SHA-256 from the independent review record, never from the working directory. Recheck the PR head independently. In the repository root, in the same shell:

```powershell
$reviewed = Read-Host 'Reviewed full PR head'
$expected = Read-Host 'Reviewed launcher SHA-256'
if ($reviewed -cnotmatch '^[0-9a-f]{40}$' -or $expected -notmatch '^[0-9a-f]{64}$') { throw 'Missing review' }
$file = 'tests/wai/stage-b/remote-lab.mjs'
if ((Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash -ne $expected) { throw 'Launcher mismatch' }
$actual = git --no-replace-objects --no-optional-locks rev-parse HEAD
if ($LASTEXITCODE -ne 0 -or $actual -cne $reviewed) { throw 'Head mismatch' }
node $file $reviewed $threads $ram $free
if ($LASTEXITCODE -ne 78) { throw 'Preflight refused' }
```

Stop. Exit 78 means HOLD even with ample space and RAM. Exit 1 rejects invalid inputs or material drift. The check compares selected Git blobs (this guide, index, SW, stage-b, function and migration directories), the SHA-256 of images.json and the ordered list of SQL hashes. It does not certify the whole host, checkout, live refs, untrusted executables or a race-free launch. The head is supplied externally to avoid a self-referential commit hash. On any update require a fresh review. For a trusted reviewer checkout only, the offline tests are:

```sh
node --test tests/wai/stage-b/remote-lab.test.mjs tests/wai/stage-b/hosted.test.mjs
```

## Mandatory evidence before any future live path

1. **Independent supervisor.** A separate disposable owned VM and isolated storage must be independently identified, authorized and demonstrably zero incremental cost. No reuse of existing Docker or WSL state. No host shares, clipboard, host ports or management sockets for workloads. Bound acquisition, daemon, decompression, browser and all writers together to 3 vCPU, 10 GiB RAM and no swap or paging. Account for host and supervisor overhead separately. Require non-overcommitted capacity. Hard caps are 20 GiB data including images, unpacking, daemon metadata and at most 16 MiB logs, 4 GiB DB including WAL, 2 GiB scratch including tmp, shm and browser. Protect 8 GiB independently beyond all writes. Demonstrate rejection at each limit on an empty test target. Space polling, sparse disks and a guest-only timeout do not suffice.
2. **External clock.** Before acquisition, independently prove termination of a wedged guest and all writers even after control loss. Maximum phase durations 300/720/180 seconds with absolute deadlines at 300/1020/1200 seconds from first acquisition. No borrowing, including on early phase completion. Failure permits teardown only. No independent proof means no start.
3. **Acquisition.** Use the exact six tuples in [images.json](../tests/wai/stage-b/images.json) and verifyBundle in bundle.mjs. Only the pinned repository paths on an independently approved HTTPS registry, no redirects, credentials or new tokens. Fail on any unapproved dependency, including runtime downloads. Verify index, unique linux/amd64 manifest, config and every layer by size and digest while streaming. Bound metadata to 1 MiB per object and compressed layers to 2 GiB total. Verify uncompressed diff_ids, expansion, tar paths, links, sparse data, inodes and import copies under hard quotas before use. Verify loaded identities. The fixture gzip test supplies no Docker storage bound.
4. **Disconnect before services.** Remove external networking outside the guest. Only shared loopback for separate non-root UIDs, no capabilities, read-only roots and role-scoped inputs. All configuration must be synthetic and local. Do not serve the checked-in cloud config or production origins. Browser gets only local anon and fixture login. Before and after testing, independently verify namespace and mounts, nonce controls and actual denied IPv4, IPv6, DNS UDP/TCP and metadata routes per role without contacting real metadata. Timeouts and tool failures are inconclusive.
5. **Outstanding implementation.** A reviewed measurement adapter for [exercise.mjs](../tests/wai/stage-b/exercise.mjs) is still missing. Never feed it rehearsal measurements as evidence. Verify fresh TLS connections on each actual DB client including Storage, with correct CA/SAN before and after rejecting plaintext, wrong host and wrong CA without login. Start with empty Supabase application schema and prerequisites, replay 0001–0027 in order once with hash and failure checks. Seed only two synthetic tenants and separate users. Use actual GoTrue, Kong, PostgREST, Storage and Edge Runtime with the [signed RPC contract](werkstatt-ai-rpc.md) and verified fixed-origin HTTPS to Auth and REST and WAI_MODE=mock. Disable all external integrations. Verify cross-tenant negatives, role revocation, kill switch, duplicate and concurrent caps, worker interruption, held charges, quarantine and replay. Test DE/AR with separate origins, CORS, controlled SW, actual dashboard, switch, logout and active/cache/IDB privacy controls.
6. **Evidence and disposal.** Keep only hashes, aggregate controls, counts and timings. No raw bodies, session material or private identifiers. On success or failure verify quiescence from outside, dispose only of the independently identified trial guest and its own disks, then prove absence from fresh inventory. On ambiguous ownership isolate and preserve. No global cleanup. No release authorization.

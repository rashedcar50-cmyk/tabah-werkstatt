# Tabah Werkstatt

Tabah Werkstatt is a static workshop PWA. It handles customers and vehicles, appointments, repair orders, stock, tyre storage, invoices, payments and workshop administration. The browser keeps a local snapshot. Supabase provides identity, workshop access, shared records, file storage and server functions.

- [Von der Registrierung zur ersten Rechnung](docs/neue-werkstatt.md) (Deutsch)
- [Module map, persistence and provisioning](ARCHITECTURE.md)
- [Fresh Supabase schema](supabase/migrations/README.md)

## Local development

Use Node.js 22 to match CI. Run these commands from the repository root.

```sh
node tests/run.js
node server.js
```

Open <http://127.0.0.1:4173/>. The server serves files directly. There is no bundling step or package installation for these commands. Stop the server with Ctrl+C.

Serving locally does **not** isolate the configured backend. Review the browser configuration in `supabase-config.js` before signing in. Use an isolated test project and invented records for development. Keep credentials and privileged configuration outside the served tree. The local server does not provision users, run Edge Functions or apply SQL.

## Checks and releases

The Node suite prints `all tests passed` on success. GitHub Actions also checks electronic invoice samples and runs the Maxi mock suite. See [CI](ARCHITECTURE.md#verification) for the differences. For a release, coordinate versioned script references in `index.html` with the service worker cache in `sw.js`. An installed client may still be serving an earlier cache.

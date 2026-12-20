// deno-lint-ignore no-import-prefix -- pinned like the fiscal Edge function, no shared import map.
import postgres from 'npm:postgres@3.4.7';
import { edge } from './entry.ts';
import { dbOptions } from './connect.mjs';

const env = Deno.env.get;
const url = env('SUPABASE_URL');
const anon = env('SUPABASE_ANON_KEY');
// Verified TLS only (connect.mjs). Missing or unusable CA/URL leaves the pool null: the service is DISABLED.
const options = env('WAI_MODE') === 'mock' && !!url && !!anon ? dbOptions(env) : null;
const pool = options ? postgres(options) : null;

Deno.serve(edge(env, pool));

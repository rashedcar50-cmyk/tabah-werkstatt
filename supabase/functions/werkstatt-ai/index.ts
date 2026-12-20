// deno-lint-ignore no-import-prefix -- pinned like the fiscal Edge function, no shared import map.
import postgres from 'npm:postgres@3.4.7';
import { edge } from './entry.ts';

const env = Deno.env.get;
const url = env('SUPABASE_URL');
const anon = env('SUPABASE_ANON_KEY');
const dbUrl = env('WAI_MOCK_DB_URL');
const enabled = env('WAI_MODE') === 'mock' && !!url && !!anon && !!dbUrl;
const pool = enabled
  ? postgres(dbUrl!, {
    prepare: false,
    ssl: 'require',
    max: 3,
    idle_timeout: 10,
    connect_timeout: 4,
    onnotice: () => {},
  })
  : null;

Deno.serve(edge(env, pool));

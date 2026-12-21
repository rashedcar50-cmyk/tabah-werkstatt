import { edge } from './entry.ts';

Deno.serve(edge((name) => Deno.env.get(name)));

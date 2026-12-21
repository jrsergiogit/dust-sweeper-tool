import { neon } from '@neondatabase/serverless';
import { randomBytes } from 'node:crypto';

export const cursorPattern = '^ds_[a-f0-9]{32}$';
export class StorageFailure extends Error {
  constructor(readonly stage:string, cause:unknown) {
    super('Pagination storage unavailable');
    const code = (cause as {code?:unknown} | null)?.code;
    const reason = typeof code==='string' && /^[A-Z0-9]{5}$/.test(code) ? code :
      cause instanceof Error && /timeout|aborted/i.test(cause.message) ? 'timeout' : 'other';
    console.warn('MCP pagination', {stage,reason});
  }
}
async function step<T>(stage:string, fn:()=>Promise<T>):Promise<T> {
  try { return await fn(); } catch(e) { throw new StorageFailure(stage,e); }
}
let ready: Promise<void> | undefined;
async function database() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new StorageFailure('configuration',null);
  const sql = await step('client',async()=>neon(url, {fetchOptions:{signal:AbortSignal.timeout(6000)}}));
  ready ??= (async () => {
    await step('table',async()=>sql`CREATE TABLE IF NOT EXISTS public.dust_mcp_cursor_v1 (
      id text PRIMARY KEY, payload text NOT NULL, expires_ms bigint NOT NULL
    )`);
    await step('index',async()=>sql`CREATE INDEX IF NOT EXISTS dust_mcp_cursor_expiry_v1
      ON public.dust_mcp_cursor_v1 (expires_ms)`);
  })().catch(e => {ready=undefined; throw e;});
  await ready;
  return sql;
}

export async function readCursor(id:string) {
  const sql = await database();
  const [row] = await step('read',async()=>sql`SELECT payload FROM public.dust_mcp_cursor_v1
    WHERE id = ${id} AND expires_ms > ${Date.now()}`);
  return row?.payload as string | undefined;
}

export async function saveCursor(payload:string, expires:number) {
  const sql = await database();
  const id='ds_'+randomBytes(16).toString('hex');
  const now=Date.now();
  if (expires<=now) throw new StorageFailure('expiry',null);
  await step('write',async()=>sql`WITH cleanup AS (
    DELETE FROM public.dust_mcp_cursor_v1 WHERE id IN (
      SELECT id FROM public.dust_mcp_cursor_v1 WHERE expires_ms <= ${now}
      ORDER BY expires_ms LIMIT 500
    )
  ) INSERT INTO public.dust_mcp_cursor_v1(id,payload,expires_ms)
      VALUES (${id},${payload},${expires})`);
  return id;
}

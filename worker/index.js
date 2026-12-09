// The Worker canary (PLAT-114): the smallest Worker that uses every path
// Prime's Builder deploys, so each one is proved here before a real site
// relies on it. It holds no data anyone needs and no credential that
// reaches anything else.
//   D1          `heartbeat`, from migrations/ (D1 migrations)
//   cron        hourly: one heartbeat row (schedules)
//   DO          Counter, migration tag v1 (Durable Object migrations)
//   version     worker/version.js, stamped at build (WORKERS_CI*)
// Routes: /api/health, /api/ready, /api/version (standards:health) and
// /api/heartbeat (when the cron last ran). Nothing here writes on a request.
import { DurableObject } from 'cloudflare:workers'
import { VERSION } from './version.js'

export const SERVICE = 'canary-worker'
// Rows kept: two days of hourly heartbeats.
export const KEEP = 48

const HEADERS = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'content-security-policy': "default-src 'none'; frame-ancestors 'none'",
}
const json = (body, status = 200, cache = 'no-store') => Response.json(body, { status, headers: { ...HEADERS, 'cache-control': cache } })

// Each ready check gets 1.5 s and answers with a fixed word or an error
// class name, never error text (standards:health).
const READY_MS = 1500
async function check(fn) {
  let timer
  try {
    const timeout = new Promise((resolve) => { timer = setTimeout(() => resolve('timeout'), READY_MS) })
    return await Promise.race([fn().then(() => 'ok'), timeout])
  } catch (e) {
    return /^[A-Za-z][A-Za-z0-9]{0,40}$/.test(e?.name || '') ? e.name : 'unreachable'
  } finally {
    clearTimeout(timer)
  }
}

const SHA = /^[0-9a-f]{7,40}$/
const BRANCH = /^[A-Za-z0-9._/-]{1,200}$/
const WHEN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/
export function version(b = VERSION) {
  const sha = typeof b.sha === 'string' && SHA.test(b.sha) ? b.sha : null
  return {
    service: SERVICE,
    sha: sha || 'dev',
    built_at: sha && typeof b.built_at === 'string' && WHEN.test(b.built_at) ? b.built_at : null,
    branch: typeof b.branch === 'string' && BRANCH.test(b.branch) ? b.branch : null,
  }
}

// One counter, in one Durable Object, bumped by the cron only.
export class Counter extends DurableObject {
  async bump() {
    const n = ((await this.ctx.storage.get('n')) || 0) + 1
    await this.ctx.storage.put('n', n)
    return n
  }
  async read() {
    return (await this.ctx.storage.get('n')) || 0
  }
}
const counter = (env) => env.COUNTER.get(env.COUNTER.idFromName('canary'))

export async function beat(env, now = Date.now()) {
  const count = await counter(env).bump()
  await env.DB.batch([
    env.DB.prepare('INSERT INTO heartbeat (at, count) VALUES (?, ?)').bind(now, count),
    env.DB.prepare('DELETE FROM heartbeat WHERE id <= (SELECT MAX(id) FROM heartbeat) - ?').bind(KEEP),
  ])
  return count
}

async function heartbeat(env) {
  const last = await env.DB.prepare('SELECT at, count FROM heartbeat ORDER BY id DESC LIMIT 1').first()
  const at = last ? new Date(last.at).toISOString().replace(/\.\d{3}Z$/, 'Z') : null
  return json({ last_at: at, count: last ? last.count : 0, counter: await counter(env).read() })
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url)
    if (request.method !== 'GET' && request.method !== 'HEAD') return json({ error: 'method not allowed' }, 405)
    if (pathname === '/api/health') return json({ ok: true, service: SERVICE })
    if (pathname === '/api/ready') {
      const checks = { db: await check(() => env.DB.prepare('SELECT 1').first()) }
      const ok = checks.db === 'ok'
      return json({ ok, checks }, ok ? 200 : 503)
    }
    if (pathname === '/api/version') return json(version(), 200, 'public, max-age=60')
    if (pathname === '/api/heartbeat') return heartbeat(env)
    return json({ error: 'not found' }, 404)
  },
  async scheduled(controller, env, ctx) {
    ctx.waitUntil(beat(env, controller.scheduledTime))
  },
}

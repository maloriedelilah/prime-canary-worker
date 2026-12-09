import { env } from 'cloudflare:test'
import { beforeEach, describe, expect, it } from 'vitest'
import worker, { KEEP, SERVICE, beat, version } from '../worker/index.js'

const get = async (path, method = 'GET') => {
  const r = await worker.fetch(new Request(`https://canary-worker.test${path}`, { method }), env)
  return { status: r.status, headers: r.headers, body: method === 'HEAD' ? null : await r.json() }
}
const cron = async (scheduledTime = Date.now()) => {
  const waits = []
  await worker.scheduled({ cron: '0 * * * *', scheduledTime }, env, { waitUntil: (p) => waits.push(p) })
  await Promise.all(waits)
}

beforeEach(async () => { await env.DB.prepare('DELETE FROM heartbeat').run() })

describe('standards:health', () => {
  it('health says it is up, calls nothing, and is never cached', async () => {
    const r = await get('/api/health')
    expect(r.status).toBe(200)
    expect(r.body).toEqual({ ok: true, service: SERVICE })
    expect(r.headers.get('cache-control')).toBe('no-store')
  })

  it('ready checks D1 with a fixed word', async () => {
    const r = await get('/api/ready')
    expect(r.status).toBe(200)
    expect(r.body).toEqual({ ok: true, checks: { db: 'ok' } })
  })

  it('ready answers 503 with an error class name, never its text, when D1 fails', async () => {
    const broken = { ...env, DB: { prepare: () => ({ first: () => Promise.reject(Object.assign(new Error('secret host db.internal'), { name: 'D1Error' })) }) } }
    const r = await worker.fetch(new Request('https://canary-worker.test/api/ready'), broken)
    expect(r.status).toBe(503)
    expect(await r.json()).toEqual({ ok: false, checks: { db: 'D1Error' } })
  })

  it('version says dev until the build stamps it', async () => {
    const r = await get('/api/version')
    expect(r.body).toEqual({ service: SERVICE, sha: 'dev', built_at: null, branch: null })
  })

  it('version passes a stamped build through and drops anything malformed', () => {
    const sha = '0123456789abcdef0123456789abcdef01234567'
    expect(version({ sha, built_at: '2026-12-07T19:00:00Z', branch: 'main' })).toEqual({ service: SERVICE, sha, built_at: '2026-12-07T19:00:00Z', branch: 'main' })
    expect(version({ sha: `${sha}<script>`, built_at: '2026-12-07T19:00:00Z', branch: 'main' })).toMatchObject({ sha: 'dev', built_at: null })
    expect(version({ sha, built_at: 'yesterday', branch: 'a b' })).toMatchObject({ sha, built_at: null, branch: null })
  })
})

describe('the cron, D1 and the Durable Object', () => {
  it('shows no heartbeat before the cron has run', async () => {
    expect((await get('/api/heartbeat')).body).toEqual({ last_at: null, count: 0, counter: expect.any(Number) })
  })

  it('writes one heartbeat per run, counted by the Counter', async () => {
    const before = (await get('/api/heartbeat')).body.counter
    await cron(Date.UTC(2026, 11, 7, 19))
    await cron(Date.UTC(2026, 11, 7, 20))
    const r = (await get('/api/heartbeat')).body
    expect(r).toEqual({ last_at: '2026-12-07T20:00:00Z', count: before + 2, counter: before + 2 })
  })

  it(`keeps only the last ${KEEP} heartbeats`, async () => {
    for (let i = 0; i < KEEP + 5; i++) await beat(env, Date.UTC(2026, 11, 1) + i * 3_600_000)
    expect((await env.DB.prepare('SELECT COUNT(*) AS n FROM heartbeat').first()).n).toBe(KEEP)
  })
})

describe('nothing else', () => {
  it('answers 404 elsewhere and 405 to anything but GET and HEAD', async () => {
    expect((await get('/')).status).toBe(404)
    expect((await get('/api/heartbeat', 'POST')).status).toBe(405)
    expect((await get('/api/health', 'HEAD')).status).toBe(200)
  })

  it('sends the hardening headers on every answer', async () => {
    for (const path of ['/api/health', '/nope']) {
      const { headers } = await get(path)
      expect(headers.get('x-content-type-options')).toBe('nosniff')
      expect(headers.get('content-security-policy')).toBe("default-src 'none'; frame-ancestors 'none'")
    }
  })
})

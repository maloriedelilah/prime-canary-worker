// The canary's two environments share nothing (rule 2): their own Worker,
// address and D1. Both carry the same cron and the same Durable Object
// migrations, so each Builder path is used in each. Run in CI with node.
import { readFileSync } from 'node:fs'

// wrangler.jsonc has whole-line comments only.
const cfg = JSON.parse(readFileSync('wrangler.jsonc', 'utf8').split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n'))
const staging = cfg
const production = cfg.env?.production || {}
let failed = 0
const check = (name, ok) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`); if (!ok) failed++ }
const routes = (e) => (e.routes || []).map((r) => r.pattern)
const d1 = (e) => (e.d1_databases || []).flatMap((d) => [d.database_name, d.database_id])

check('an account is named', /^[0-9a-f]{32}$/.test(cfg.account_id || ''))
check('the Workers differ', staging.name && production.name && staging.name !== production.name)
check('no address is shared', routes(staging).length > 0 && routes(production).length > 0 && !routes(staging).some((r) => routes(production).includes(r)))
check('every address is under soyarma.net (out of Account cookie scope)', [...routes(staging), ...routes(production)].every((r) => r.endsWith('.soyarma.net')))
check('no D1 is shared', d1(staging).length && d1(production).length && !d1(staging).some((x) => d1(production).includes(x)))
check('no workers.dev address', staging.workers_dev === false && production.workers_dev === false)
check('both run the same cron', JSON.stringify(staging.triggers) === JSON.stringify(production.triggers) && (staging.triggers?.crons || []).length === 1)
check('both carry the same Durable Object migrations', JSON.stringify(staging.migrations) === JSON.stringify(production.migrations) && (staging.migrations || []).length > 0)
check('the build is npm run build', cfg.build?.command === 'npm run build')

if (failed) { console.log(`config-check: ${failed} failed`); process.exit(1) }
console.log('config-check: all passed')

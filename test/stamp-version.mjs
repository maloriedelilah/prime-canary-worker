// The shared stamp script (ADS-243, Errata room 93 #5590): byte-identical
// with the blog's and the board's copies, and it stamps what /api/version
// reads. Run in CI with node, outside the Workers test pool.
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, copyFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// sha256 of scripts/stamp-version.mjs in the-kanban#104 and authortools-blog#19.
const SHARED = 'b4f0be8ce5f1ed9fd2f0ff96428834124875f25521a1dfda37257fd28406996f'
let failed = 0
const check = (name, ok, got = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : `: ${got}`}`); if (!ok) failed++ }

const src = readFileSync('scripts/stamp-version.mjs')
const sha = createHash('sha256').update(src).digest('hex')
check('scripts/stamp-version.mjs is the shared copy, byte for byte', sha === SHARED, sha)

function stamp(env) {
  const dir = mkdtempSync(join(tmpdir(), 'stamp-'))
  mkdirSync(join(dir, 'scripts')); mkdirSync(join(dir, 'worker'))
  copyFileSync('scripts/stamp-version.mjs', join(dir, 'scripts/stamp-version.mjs'))
  copyFileSync('worker/version.js', join(dir, 'worker/version.js'))
  const r = spawnSync(process.execPath, ['scripts/stamp-version.mjs', 'worker/version.js'], { cwd: dir, env: { PATH: process.env.PATH, ...env }, encoding: 'utf8' })
  return { status: r.status, out: readFileSync(join(dir, 'worker/version.js'), 'utf8') }
}
const C = '6b9449d0123456789abcdef0123456789abcdef0'
const good = stamp({ WORKERS_CI_COMMIT_SHA: C, WORKERS_CI_BRANCH: 'main' })
const m = good.out.match(/^export const VERSION = (.*)$/m)
const v = m && JSON.parse(m[1])
check('a Workers Builds build stamps the sha, the branch and a time to the second', good.status === 0 && v?.sha === C && v?.branch === 'main' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(v?.built_at), good.out)
const local = stamp({})
check('a build with no sha leaves the dev copy', local.status === 0 && local.out === readFileSync('worker/version.js', 'utf8'), local.out)
const bad = stamp({ WORKERS_CI_COMMIT_SHA: `${C}'; x//` })
check('a malformed sha leaves the dev copy', bad.status === 0 && bad.out === readFileSync('worker/version.js', 'utf8'), bad.out)

if (failed) { console.log(`stamp-version: ${failed} failed`); process.exit(1) }
console.log('stamp-version: all passed')

// Bakes what's being built into the module GET /api/version reads
// (standards:health). One copy, byte-identical in every Worker repo, until
// the shared library's health module replaces it.
//
//   node scripts/stamp-version.mjs worker/version.js   (or worker/version.ts)
//
// Run by `npm run build` in Workers Builds, after the tests. Workers Builds
// sets WORKERS_CI_COMMIT_SHA and WORKERS_CI_BRANCH; without a well-formed
// sha (a local build) the committed dev copy is left as it is. Only
// well-formed values go in: a 7-40 hex sha, an ISO time to the second, a
// plain branch name.
import { writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const target = process.argv[2]
if (!target || !/^worker\/version\.(js|ts)$/.test(target)) {
  console.error('stamp-version: name the module to write, worker/version.js or worker/version.ts')
  process.exit(1)
}
const sha = (process.env.WORKERS_CI_COMMIT_SHA ?? '').trim().toLowerCase()
const branch = (process.env.WORKERS_CI_BRANCH ?? '').trim()
if (!/^[0-9a-f]{7,40}$/.test(sha)) {
  console.log(`stamp-version: WORKERS_CI_COMMIT_SHA is ${sha ? 'not a commit sha' : 'not set'}; /api/version keeps "sha": "dev".`)
  process.exit(0)
}
const version = {
  sha,
  built_at: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
  branch: /^[A-Za-z0-9._/-]{1,200}$/.test(branch) ? branch : null,
}
writeFileSync(resolve(process.cwd(), target), `// Stamped by scripts/stamp-version.mjs in Workers Builds. The committed copy holds the dev values.\nexport const VERSION = ${JSON.stringify(version)}\n`)
console.log(`stamp-version: /api/version will report ${version.sha.slice(0, 7)} on ${version.branch ?? 'an unnamed branch'}, built ${version.built_at}.`)

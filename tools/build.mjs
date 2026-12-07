// `npm run build`. Prime's Builder sets WORKERS_CI=1, as Workers Builds does.
// There it runs the tests, so a failing test stops the deploy, and then stamps worker/version.js
// with the commit being deployed, for /api/version (scripts/stamp-version.mjs,
// the copy every Worker repo shares; standards:health). Anywhere else it does
// nothing. It's Node rather than a shell one-liner so it runs on Windows too.
import { spawnSync } from 'node:child_process'

if (process.env.WORKERS_CI === '1') {
  const run = (cmd, args) => spawnSync(cmd, args, { stdio: 'inherit', shell: process.platform === 'win32' }).status ?? 1
  const tests = run('npx', ['vitest', 'run'])
  if (tests !== 0) process.exit(tests)
  const stamp = run(process.execPath, ['scripts/stamp-version.mjs', 'worker/version.js'])
  if (stamp !== 0) process.exit(stamp)
}

# prime-canary-worker

The Worker canary (PLAT-114). It's the smallest Worker that uses every path Prime's Builder deploys, so each path is proved here before a real site relies on it. It holds no data anyone needs and no credential that reaches anything else.

| Path | Here |
|---|---|
| D1 migrations | `migrations/`, binding `DB`: an hourly `heartbeat` row, two days kept |
| Cron schedules | `0 * * * *` |
| Durable Objects and their migrations | `Counter`, tag `v1`, bumped by the cron |
| Version stamp | `worker/version.js`, written by `scripts/stamp-version.mjs` (the shared copy) when `WORKERS_CI=1` |

## Addresses

| Environment | Worker | Address |
|---|---|---|
| production (`--env production`) | `canary-worker` | https://canary-worker.soyarma.net |
| staging (the top level) | `canary-worker-staging` | https://canary-worker-staging.soyarma.net |

The canaries live under soyarma.net on purpose. Account's session cookie is scoped to `.authortools.net`, and the sites we experiment on shouldn't receive it.

- `/api/health`, `/api/ready` and `/api/version` follow standards:health.
- `/api/heartbeat` says when the cron last ran and what the Counter holds, so a deploy can be checked end to end.

## Deploys

Only Prime's Builder deploys this. Workers Builds isn't connected, and no Cloudflare token exists in GitHub. In Prime, go to **Sites → canary-worker → Deploys**.

## Checks

```
npm ci
npm test                      # the Worker, in workerd, with D1 and the DO
node test/stamp-version.mjs   # the shared stamp script, byte for byte
node test/config-check.mjs    # staging and production share nothing
npx wrangler deploy --dry-run [--env production] --outdir /tmp/out
```

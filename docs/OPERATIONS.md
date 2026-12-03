# Operations runbook

Short, practical steps for running Un BookStep. Everything here is safe to repeat.

## After deploying the logging fix (do this once)

Before this fix, login and refresh responses wrote the session cookies (access token and refresh
token) into the server logs. Deploying the fix stops new leaks, but tokens already in old logs stay
valid until they expire, so sign everyone out once:

```bash
# development
CONFIRM=yes npm run sessions:revoke-all --prefix server

# production (compiled)
CONFIRM=yes node dist/scripts/revoke-all-sessions.js
```

Everyone has to sign in again. Nothing happens unless `CONFIRM=yes` is set. Also delete or expire
any old log archives that may contain tokens.

## Check that no sample data is live

The development seed (`SEED_ON_BOOT=true`) creates two fictional mentors and courses whose videos
are placeholder clips. It only runs on an empty non-production database, but if a live database was
ever seeded from a laptop, check it:

```bash
npm run audit:sample-data --prefix server             # report only
npm run audit:sample-data --prefix server -- --apply  # remove fictional mentors, unpublish placeholder-only courses
```

It never deletes a course or lesson. Put the real YouTube video IDs in from the admin panel, then publish.

## Production environment checklist

| Variable | Why |
| --- | --- |
| `TRUST_PROXY=1` (or your real hop count) | Without it every visitor shares one IP, so one rate limit |
| `REDIS_URL` | Rate limits survive restarts and are shared between instances |
| `COOKIE_DOMAIN=.yourdomain.com` | Lets the site and the API share session cookies |
| `GLOBAL_RATE_LIMIT_PER_MINUTE` | Requests per IP per minute (default 300). Raise it if students on shared campus or carrier IPs get blocked |
| `STUDENT_AI_*` | Daily limit per student, global daily cap, concurrency, timeout |

The API prints a warning at startup if `TRUST_PROXY` or `REDIS_URL` is missing in production.

## Removing a file from git history

Deleting a file does not remove it from earlier commits. If a file with personal data was ever pushed
to a public repository, rewrite history (this changes commit IDs and needs a force push, so tell
collaborators first):

```bash
pip install git-filter-repo
git filter-repo --path server/src/config/seedData.json --path client/src/data/seedData.json --invert-paths
git push --force --all
```

Then ask GitHub support to purge cached views if the repository was public.

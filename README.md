# Twiggy Genie

Phase 1 provides the Next.js shell and isolated MCP transport tests. Public tools, account creation and ordering are pending. See the [phase tracker](implementation-plans/README.md) and [contract review](docs/contract.md).

## Local development

Use Node 24 and npm. Run `npm ci`, then `npm run dev` and open http://localhost:3000. Run `npm run check` for lint, type generation, TypeScript, tests and production build. These commands require no database or model keys.

## Atlas and seed

Copy `.env.example` to `.env.local`. Set the Atlas SRV URI and separate app and test database names. Configure the same server variables in Vercel for the intended environment. Keep credentials out of public variables and logs. AICredits key and model are optional. No model calls are made in this phase.

- `npm run db:check` pings Atlas and checks read access to both databases.
- Extract the [organizer dataset](https://d2ufls9ug2ki79.cloudfront.net/uploaded/1797832421911-twiggy_genie_v1.zip) into `1797832421911-twiggy_genie_v1/twiggy_genie_v1/` so that the JSON files are directly inside that directory. The raw files are excluded from Git and deployment. Seed Atlas locally.
- `npm run seed -- --dry-run` checks catalogue counts, IDs and references without connecting.
- `npm run seed -- --test` targets the test database. `npm run seed` targets the app database. Each creates unique ID indexes and replaces or inserts matching restaurant and dish documents. Neither clears unrelated documents or reads eval expectations.

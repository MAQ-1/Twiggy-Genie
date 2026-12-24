# Twiggy Genie

[Live Twiggy Genie shell](https://twiggy-genie-ten-lyart.vercel.app/)

The local app includes accounts, profile restrictions, eval tokens, catalogue search, menus and isolated MCP transport tests. Public MCP tools and ordering are pending. See the [phase tracker](implementation-plans/README.md) and [catalogue contract](docs/contract.md#catalogue-service).

## Local development

Use Node 24 and npm. Run `npm ci`, then `npm run dev` and open http://localhost:3000. Run `npm run check` for lint, type generation, TypeScript, tests and production build. These commands require no database or model keys.

## Accounts

Use Node 24.7 or later in the 24.x line for built-in Argon2id. Configure Atlas before signing in. The account service needs permission to create indexes. With VERIFY_ATLAS=1 the test suite creates temporary accounts in the test database, removes them after the test, and leaves short-lived rate counters to expire.

At /, create an account with your delivery address, diet, allergens and budget. You can enter coordinates for delivery estimates. Sign-in replaces the previous seven-day browser session. Under Personal MCP token, generate and copy the token immediately. Leaving the page or saving settings hides the token. Regenerate or revoke it there. Logging out only ends browser access.

For an isolated simulated account, POST JSON to /api/eval/token with Content-Type application/json.

```json
{"diet":"veg","allergens":["nuts"],"city":"Mumbai","budget":500}
```

Each successful request returns only `{"token":"…"}`. Keep it private. The bearer verifier is available to server code. The /mcp route follows in Phase 5.

## Atlas and seed

Copy `.env.example` to `.env.local`. Set the Atlas SRV URI and separate app and test database names. Configure the same server variables in Vercel for the intended environment. Keep credentials out of public variables and logs. AICredits key and model are optional. No model calls are made in this phase.

- `npm run db:check` pings Atlas and checks read access to both databases.
- Extract the [organizer dataset](https://d2ufls9ug2ki79.cloudfront.net/uploaded/1797832421911-twiggy_genie_v1.zip) into `1797832421911-twiggy_genie_v1/twiggy_genie_v1/` so that the JSON files are directly inside that directory. The raw files are excluded from Git and deployment. Seed Atlas locally.
- `npm run seed -- --dry-run` validates the JSON and CSV, including audited names, field ranges, counts and references without connecting.
- `npm run seed -- --test` targets the test database. `npm run seed` targets the app database. Each creates unique ID indexes and replaces or inserts matching restaurant and dish documents. Neither clears unrelated documents or reads eval expectations.
- Each seed verifies the entire stored catalogue against the sanitized import. Extra rows fail verification. With the dataset extracted, `npm run check` includes raw-file comparisons. Set `VERIFY_ATLAS=1` to repeat them against the seeded app database. Without the dataset the offline suite skips the raw-file test.

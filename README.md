# RelateDB

Learn how database tables relate to each other by building them. Draw models, connect them, follow a row from one table to the next, and read the SQL and code that the diagram becomes.

## Run it locally

You need Node 22 or newer and a PostgreSQL database.

```bash
npm install
cp server/.env.example server/.env        # set DATABASE_URL and CORS_ORIGINS
cp client/.env.example client/.env        # optional, the default is localhost:4000
npm --workspace server run migration:run  # creates the `relatedb` schema
npm run dev                               # API on 4000, app on 5173
```

The database may be shared with another application. RelateDB keeps everything in the schema named by `DB_SCHEMA` and refuses to start on `public`.

| Command | What it does |
| --- | --- |
| `npm run dev` | API and client together |
| `npm run typecheck` | TypeScript, both workspaces |
| `npm run lint` | ESLint, no warnings allowed |
| `npm run format` | Prettier |
| `npm run build` | Production builds |

## Deploy

**API on Render.** Create a Blueprint from this repository. `render.yaml` describes the service. Render asks for `DATABASE_URL` and `CORS_ORIGINS` (the address of the client, for example `https://your-app.vercel.app`). `ANTHROPIC_API_KEY` is optional.

**Client on Vercel.** Import the repository, set the root directory to `client`, and set `VITE_API_URL` to the API address with its prefix, for example `https://relatedb-api.onrender.com/api/v1`.

If Render gives the API another address, change `connect-src` in `client/vercel.json` to match. The browser blocks every request to an address that is not listed there.

## More

[docs/architecture.md](docs/architecture.md) explains how the code is organised and why.

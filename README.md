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
| `npm test` | Vitest, both workspaces. It uses no database and no AI provider |
| `npm run format` | Prettier |
| `npm run build` | Production builds |

## Work on a project together

Open a project and choose **Share**. Add people by their email. Someone with an account gets access at once, and an email with the link. Someone without one gets an invitation: they create an account through its link, and the project opens. Emails go out once email is set up, as described in [docs/email.md](docs/email.md). Without it, the Share window gives you the link to send yourself.

| Access | What it allows |
| --- | --- |
| Can view | Read only: look around, export, and make a copy of their own |
| Can edit | Read and write: models, relationships, sample data, notes and the name |
| Can manage | The same, and choose who has access |
| Owner | Everything. Only the owner can delete the project |

Changes by others appear within about 15 seconds. When two people edit at the same time, both sets of changes are kept. If they changed the very same thing, such as the name of one column, the last one saved wins.

## Switch on AI

AI is optional. It answers questions, drafts models from a description or a picture, reviews a design, and writes user stories from the models (the **Stories** tab). Provider keys are entered in the app, never in `.env`.

1. Set `AI_KEYS_SECRET` in `server/.env` to at least 32 random characters. It encrypts the saved keys, so keep it: with another secret they cannot be read. Two servers that share a database, such as your computer and Render, need the same one.
2. Run `npm --workspace server run migration:run`, then restart the API.
3. Sign up in the app, then make that account an admin: `npm --workspace server run admin:grant -- you@example.com`. Reload the page.
4. Open **AI settings** in the account menu. Under **For everyone**, add a key from Anthropic, OpenAI, Google or Ollama.
5. Give people tokens under **For everyone**. Every account starts with none, because anyone can sign up and the key is billed to you.

Anyone can also add a key of their own under **For you**. It is used instead of the shared one, and no tokens are counted.

`npm --workspace server run admin:revoke -- you@example.com` takes the admin role away.

## Deploy

**API on Render.** Create a Blueprint from this repository. `render.yaml` describes the service. Render asks for `DATABASE_URL`, `CORS_ORIGINS` (the address of the client, for example `https://your-app.vercel.app`) and, for email, `EMAIL_APPS_SCRIPT_URL` and `EMAIL_APPS_SCRIPT_TOKEN`. It creates `AI_KEYS_SECRET` itself. Every deploy runs the pending migrations before the API starts.

**Client on Vercel.** Import the repository, set the root directory to `client`, and set `VITE_API_URL` to the API address with its prefix, for example `https://relatedb-api.onrender.com/api/v1`.

If Render gives the API another address, change `connect-src` in `client/vercel.json` to match. The browser blocks every request to an address that is not listed there.

## More

[docs/architecture.md](docs/architecture.md) explains how the code is organised and why.

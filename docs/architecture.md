# Architecture

## The two halves

`client` is a React app that does nearly all the work. `server` is an Express API that stores accounts, projects and lesson progress, and passes requests to AI providers.

The model, its relationships, its sample rows, the validation, the SQL and the generated code are all computed in the browser. That keeps the diagram, data, query and code views in step without a request, and it means that everything except saving works while the API is slow or asleep.

## One document

A project is one JSON document, `ProjectDoc` (`client/src/engine/types.ts`): entities, relationships, sample records, card positions. Every view derives from it, so a change in one place appears everywhere. Undo is a list of earlier documents.

A one-to-many or one-to-one relationship stores which columns hold the foreign key. A many-to-many stores no columns. It names a junction entity and the two real relationships that form it.

## Client layers

| Folder | Holds |
| --- | --- |
| `engine/` | Pure functions on the document. No React, no network. |
| `content/lessons/` | Lesson text, models, exercises and quizzes as data |
| `transport/`, `endpoints/`, `hooks/` | HTTP client, one function per API route, and TanStack Query on top |
| `stores/` | The open project: document, history, selection, save state |
| `components/`, `pages/` | The interface |

Rules worth keeping:

- Components never call the API. They use a hook.
- The engine never changes a model on its own. Validation returns issues with fixes the learner may apply. Import returns questions for anything it only suspects. Code for a model that is already there corrects it in place (`engine/import/update.ts`), so ids, relationships and rows stay.
- C# is read with its Entity Framework configuration when that is there (`efConfig.ts`, `efLinks.ts`): it decides about keys, owned types, junction tables, lengths and delete rules. Without it, conventions and questions do.
- `components/workspace/Panel.tsx` holds both sidebars. Their edge can be dragged (or moved with the arrow keys), and the width is kept in this browser.
- The Flow view reads a whole C# project (`engine/flow/`, in a worker): `csharp.ts` finds classes and statements, `queries.ts` follows a call through the repositories to the query it runs, `flows.ts` turns a MediatR handler into steps, `advice.ts` judges the queries, `fixes.ts` writes each suggestion in the project's own code (or marks it as only the idea) and `explain.ts` says what each part of a line means. The code is kept in IndexedDB per project (`utils/codeFolder.ts`) and never sent to the server. Its numbers are estimates from the code, not measurements.
- An exercise is judged by a predicate on the resulting document, so any route to the answer counts.

## Saving

Changes are saved about a second after the last one. Every save carries the `revision` it started from, and the server answers 409 if the stored one is newer. The client then fetches the newer one, joins both sets of changes by comparing them with the revision they started from (`engine/merge.ts`), and saves again. So neither two tabs nor two people overwrite each other. An open project also asks every 15 seconds whether there is something newer (`hooks/useLiveProject.ts`). Taking in changes of others clears the undo history, because undoing further back would take back their work too.

## Server layers

Routes, validators, controllers, services and repositories, grouped by module under `server/src/modules`. Each response has the envelope `{ success, message, statusCode, data, errors, meta? }`. Every progress query is limited to the signed-in user. Every project query is limited to the owner and the people in `project_members`, whose `role` is `viewer`, `editor` or `manager`. The rights are checked in the queries and services of `modules/projects`. The client hides what someone may not do, but that is only for convenience.

Someone without an account is invited through `project_invitations`. Emails are not verified at sign-up, so signing up with an invited address gives no access by itself. It takes the secret link from the email, of which only a hash is stored, and an account with the address it was sent to.

Passwords are stored as salted scrypt hashes. A session is a random token, of which only a hash is stored. It is sent as a bearer token, so there are no cookies to protect from cross-site requests.

## AI

Optional, and off until someone saves a provider key. The teaching steps, explanations, checks and lessons are written by the engine and need no AI.

### Rules

- **The engine is the judge.** AI explains, drafts and advises. The tutor gets the engine's facts and may not contradict them. A design review sits apart from the issues, and never calls anything an error.
- **Nothing is applied without a person.** A model draft goes through `buildDoc`, like pasted code, and is added only from the preview. User stories are not saved: they are copied or downloaded, and a story the AI had to guess is marked as assumed.
- **Feature code calls `AiService` and nothing else.** It never sees an SDK, a key or a vendor's error.

### How a request runs

`AiService` picks the key, checks the balance, calls the provider, falls back if needed, writes the log, and charges.

1. **Key.** The person's own keys come before the app's. Within each, a key pinned to this feature comes before the key in use.
2. **Balance.** Only the app's key is metered. An empty balance stops the request before it reaches the provider.
3. **Call.** Each vendor has a stateless adapter in `infrastructure/ai`, which turns its errors into one of seven kinds. A JSON reply that does not fit is sent back once. A model that cannot see is asked again without the pictures, and the person is told.
4. **Fallback.** When a model has reached its quota or rate limit, the models its owner starred are tried, four at most. A request never moves to another owner's key, or to another model once text has been shown.
5. **Log.** One row per try, with counts and no content.
6. **Charge.** Only a request that worked is charged, for what it used and never below zero. When a person stops an answer halfway, the charge is estimated from its length.

### Keys

Keys are sealed with AES-256-GCM under `AI_KEYS_SECRET`. The owner and provider are part of the seal, so a value copied to another row does not open. `AiCredentialService` is the only place that opens one. A key is never returned, logged or put in a message.

An Ollama address is typed by a person and called by the server. In production it must be https and may not be a private address, redirects are refused, and a saved key is never sent to a new address. A public name that resolves to a private address is not caught.

### Who may do what

`config/permissions.ts` maps people to permissions, and code asks for a permission. `users.is_admin` is set only by `npm run admin:grant`, because emails are not verified. Changes to keys, balances and metering are written to the server log with `audit`.

### Adding a feature

1. Add its id to `features.ts` on the server and to `AI_FEATURES` in the client.
2. Write its prompt, Zod schema, JSON schema and tidy-up in `modules/ai/domain`. Put what a person typed in a `section`, and add any new tag to `PROMPT_TAGS`. In the JSON schema every property is required and `additionalProperties` is false.
3. Add a service that calls `AiService`, and a route with `aiRateLimiter`.
4. Wrap its screen in `AiGate`.

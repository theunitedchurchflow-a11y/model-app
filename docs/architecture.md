# Architecture

## The two halves

`client` is a React app that does nearly all the work. `server` is an Express API that stores accounts, projects and lesson progress, and passes questions to the AI tutor.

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
- The engine never changes a model on its own. Validation returns issues with fixes the learner may apply. Import returns questions for anything it only suspects.
- An exercise is judged by a predicate on the resulting document, so any route to the answer counts.

## Saving

Changes are saved about a second after the last one. Every save carries the `revision` it started from, and the server answers 409 if the stored one is newer. The client then stops saving and offers to load the newer version, so two tabs cannot overwrite each other.

## Server layers

Routes, validators, controllers, services and repositories, grouped by module under `server/src/modules`. Each response has the envelope `{ success, message, statusCode, data, errors, meta? }`. Every project and progress query is limited to the signed-in user.

Passwords are stored as salted scrypt hashes. A session is a random token, of which only a hash is stored. It is sent as a bearer token, so there are no cookies to protect from cross-site requests.

## AI tutor

Optional, and off without `ANTHROPIC_API_KEY`. The teaching steps, explanations and lessons are written by the engine and need no AI. The tutor receives a plain-text description of what is on screen and streams its answer.

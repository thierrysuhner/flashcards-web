# Design decisions

## D-001 — Who is the deck owner without an account system

**Chosen:** A deck stores the visitor id of its creator (Deck.ownerVisitorId); the owner is the visitor whose cookie id equals it.

**Alternatives:** User accounts with passwords; A secret edit link per deck

**Why:** The requirements only ask for a random visitor id cookie (REQ-011) and for owner-only edit/delete (REQ-003, REQ-004); accounts would add features nobody asked for.

**Affects:** Deck, DeckService, VisitorSessionMiddleware, REQ-003, REQ-004, REQ-011

## D-002 — Review levels and intervals

**Chosen:** Levels 0 to 4. 'knew it' sets level = min(level+1, 4) and due = today + intervals[level-1] with intervals [1, 3, 7, 21]. 'didn't know it' sets level 0 and due tomorrow. No progress row means due now.

**Alternatives:** Four levels with a separate 'mastered' flag; Storing the interval on the card

**Why:** Exactly the four intervals of REQ-008, the cap of REQ-008-AC3 and the level 0 / next-day rule of REQ-009-AC3; 'never studied = due now' of REQ-017 follows from the missing row.

**Affects:** ReviewScheduler, ReviewProgress, StudySessionService, REQ-008, REQ-009, REQ-017

## D-003 — Where the running study session lives

**Chosen:** Sessions are kept in memory in StudySessionService (Map keyed by visitorId + deckId); only progress is persisted.

**Alternatives:** A sessions/session_cards table in SQLite; Cookie-stored session state

**Why:** One Node process, at most 30 parallel students (REQ-015); the queue is short-lived and a lost session only means restarting it.

**Affects:** StudySessionService, StudySession, REQ-010, REQ-015

## D-004 — 'Study all cards anyway' mode

**Chosen:** One session class with a recordProgress flag; answerCard writes no progress when it is false.

**Alternatives:** A separate study mode class; Ignoring answers in the controller

**Why:** Keeps REQ-018 in one place (the service) instead of spreading the rule over the controllers.

**Affects:** StudySession, StudySessionService, REQ-018

## D-005 — Layering into components

**Chosen:** Three components: web (Express routes and views), core (validation, decks, cards, study and schedule rules), storage (repositories and the SQLite connection).

**Alternatives:** One flat component; Controller talks to SQL directly

**Why:** The rules of REQ-008/009/016/018 must be testable without HTTP, and all SQL stays in one place.

**Affects:** web, core, storage, ALL

## D-006 — SQLite driver in Node

**Chosen:** SQLite through Node's built-in node:sqlite module (new DatabaseSync(filePath), prepare().run/get/all, exec for PRAGMA and BEGIN/COMMIT/ROLLBACK), wrapped by one Database class. The module is obtained with a dynamic load inside Database.open, never with a top-level import. better-sqlite3 and any other native addon are NOT dependencies.

**Alternatives:** better-sqlite3 (native addon, must be compiled); node-sqlite3 with callbacks/promises; an ORM such as Sequelize

**Why:** The run environment has no compiled better-sqlite3 native binding, so every database-backed test failed at import time ('Could not locate the bindings file'). node:sqlite ships with Node itself, needs no compilation, and still gives synchronous prepared statements in plain JavaScript for the one-file database of REQ-014-AC2 and the timing of REQ-015.

**Affects:** Database, DeckRepository, CardRepository, ProgressRepository, VisitorRepository, App, REQ-001, REQ-014, REQ-015

## D-007 — Computing the due cards

**Chosen:** One SQL query on cards LEFT JOIN progress for the requesting visitor, due when the progress row is missing or dueDate <= today; the deck list uses one LEFT JOIN + COUNT query.

**Alternatives:** Loading all cards and filters in JavaScript; A separate due-date table per day

**Why:** Avoids N+1 queries so the pages stay under one second with 10 decks of 300 cards (REQ-015) and keeps progress strictly per visitor (REQ-012).

**Affects:** ProgressRepository, DeckRepository, REQ-012, REQ-015, REQ-017

## D-008 — Progress when cards are edited or deleted

**Chosen:** Editing changes only cards.front/back/note, so the card id and all progress rows stay. Deleting a card deletes its progress rows for all visitors in the same transaction (foreign key cascade plus explicit delete).

**Alternatives:** Delete and re-insert the card on edit; Keep orphan progress rows

**Why:** Directly implements REQ-013-AC1 and REQ-013-AC2.

**Affects:** CardService, CardRepository, ProgressRepository, REQ-013

## D-009 — Server-side flip

**Chosen:** Flipping is a normal GET request (StudyController.flipCard) that re-renders the same card with its back side; no client-side framework, no JSON API.

**Alternatives:** Small inline JavaScript toggle; A JSON endpoint plus fetch

**Why:** Matches REQ-014-AC1 (HTML generated on the server, no client-side framework) and keeps the flip state in the rendered page.

**Affects:** StudyController, REQ-007, REQ-014

## D-010 — Node.js runtime pinned so that node:sqlite is actually loadable from every entry point

**Chosen:** The application requires Node.js >= 22.5. On Node 22.x the npm start AND npm test scripts run the process with --experimental-sqlite through NODE_OPTIONS (documented in README and in package.json), so test files that import src/database.js directly start with the same runtime; from Node 23 on the flag is unnecessary and the environment should prefer it. App.start and Database.checkRuntime verify process.version and the flag before any module load and stop with the message 'node:sqlite requires Node.js >= 22.5; on Node 22.x start with --experimental-sqlite' instead of a module bindings error. better-sqlite3 stays out of package.json.

**Alternatives:** Require Node.js >= 23 only, where node:sqlite is unflagged; Provide/compile the better-sqlite3 native binding in the environment; Fall back to node-sqlite3 or an ORM

**Why:** node:sqlite was introduced in Node 22.5 and only became unflagged in Node 23, so the driver swap is only real once the runtime and the flag are part of the design AND reach every entry point — not just npm start, because the failing acceptance test imports the storage layer from the test runner. Without this the same start-up failure reappears silently.

**Affects:** Database, App, storage, REQ-001, REQ-014, REQ-015

## D-011 — When the node:sqlite module is loaded

**Chosen:** No module of the storage layer imports or requires 'node:sqlite' at load time. Database.checkRuntime() inspects process.version, process.execArgv and NODE_OPTIONS without loading anything, and only then does Database.open obtain the module with a dynamic require('node:sqlite') in try/catch (or await import) and create the DatabaseSync connection.

**Alternatives:** Top-level `import { DatabaseSync } from 'node:sqlite'` in src/database.js; A lazy proxy that loads the driver on first query

**Why:** A top-level import throws at load time on any runtime without the built-in, i.e. before any check can run — that is exactly the failure that hides the real cause ('Could not locate the bindings file' / missing module) and keeps importing src/database.js from a test from ever reaching the deck logic of REQ-001-AC1. Loading dynamically after the check turns an obscure load error into the clear RuntimeError the design promises.

**Affects:** Database, App, storage, REQ-001-AC1, REQ-014-AC2

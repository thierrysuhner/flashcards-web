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

## D-004 — '''''''Study all cards anyway'''' mode'''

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

**Chosen:** One SQL query on cards LEFT JOIN progress for the requesting visitor, due when the progress row is missing or dueDate <= today; the deck list uses one LEFT JOIN + COUNT + COUNT DISTINCT CASE query.

**Alternatives:** Loading all cards and filters in JavaScript; A separate due-date table per day; One due-count query per deck on the home page

**Why:** Avoids N+1 queries so the pages stay under one second with 10 decks of 300 cards (REQ-015) and keeps progress strictly per visitor (REQ-012). The single grouped query also yields the per-deck dueCount of REQ-005-AC3/AC4 without a query per deck.

**Affects:** ProgressRepository, DeckRepository, REQ-012, REQ-015, REQ-017, REQ-005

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

## D-010 — Node.js runtime for node:sqlite

**Chosen:** The application requires Node.js >= 22.5 and no runtime flag: node:sqlite is available unflagged there (verified on Node 22.23), so npm start, npm test and direct test imports of src/database.js all run without --experimental-sqlite and without NODE_OPTIONS. App.start and Database.checkRuntime only verify process.version and stop with 'node:sqlite requires Node.js >= 22.5' on older runtimes. better-sqlite3 stays out of package.json.

**Alternatives:** Require the --experimental-sqlite flag on Node 22.x; Require Node.js >= 23 only; Provide/compile the better-sqlite3 native binding in the environment

**Why:** The failing database-backed tests run on a Node 22.x runtime where node:sqlite already works unflagged; demanding a flag made the design reject a working runtime and kept the tests from reaching the deck logic. The version check remains as the clear error instead of a module bindings error.

**Affects:** Database, App, storage, REQ-001, REQ-014, REQ-015

## D-011 — When the node:sqlite module is loaded

**Chosen:** No module of the storage layer imports or requires 'node:sqlite' at load time. Database.checkRuntime() inspects process.version without loading anything, and only then does Database.open obtain the module with a dynamic require('node:sqlite') in try/catch (or await import) and create the DatabaseSync connection.

**Alternatives:** Top-level `import { DatabaseSync } from 'node:sqlite'` in src/database.js; A lazy proxy that loads the driver on first query

**Why:** A top-level import throws at load time on any runtime without the built-in, i.e. before any check can run — that is exactly the failure that hides the real cause ('Could not locate the bindings file' / missing module) and keeps importing src/database.js from a test from ever reaching the deck logic of REQ-001-AC1. Loading dynamically after the check turns an obscure load error into the clear RuntimeError the design promises.

**Affects:** Database, App, storage, REQ-001-AC1, REQ-014-AC2

## D-012 — What StudySession.nextCard() returns

**Chosen:** nextCard() returns the full Card (id, front, back, note). The queue keeps card ids, StudySession holds a CardRepository and loads the first queued id with CardRepository.findById on every call. submitAnswer still takes the card id (the test does nextCard().id), StudySessionService.answerCard validates it against nextCard().id, and StudyController renders the Card from nextCard() instead of looking the id up itself.

**Alternatives:** nextCard() returns a card id and the caller loads the Card; The queue stores Card objects loaded at startSession time

**Why:** The acceptance tests drive a session with `const card = session.nextCard(); session.submitAnswer(card.id, true)` and expect id/front/back, so nextCard() must yield the Card. Keeping ids in the queue plus a repository lookup means a text edit is visible on the next study and a progress write is keyed correctly, which the id-only version broke (card.id undefined, endless loop) and a snapshot of Card objects at session start would miss edits made during the session.

**Affects:** StudySession, StudySessionService, StudyController, CardRepository, REQ-017, REQ-010, REQ-007, REQ-003

## D-013 — Deferral of a card answered 'didn't know it' and the session end condition

**Chosen:** submitAnswer moves the card id to a deferred list, counts the answers given since then, and appends the deferred card to the end of the queue when the counter reaches 5; if the queue empties earlier the remaining deferred cards are appended at once. isFinished() is true only when the queue and the deferred list are both empty. An id that is not the current card raises SessionError instead of being silently ignored.

**Alternatives:** Put the card back immediately at the end of the queue; Finished when the queue is empty, ignoring the deferred list; Count the deferred card itself in the 5

**Why:** REQ-009-AC2 requires exactly 5 other cards in between, and REQ-010-AC1 keeps the session open while any card is not yet answered 'knew it'; a silently ignored answer was what made the session never finish.

**Affects:** StudySession, StudySessionService, REQ-009-AC2, REQ-010-AC1, REQ-010-AC2

## D-014 — How the home page counts due cards per deck

**Chosen:** DeckService.listDecks(visitorId, today) delegates to one grouped query DeckRepository.findAllWithDueCount(visitorId, today) that returns name, cardCount and dueCount per deck (LEFT JOIN progress on visitorId, due when the progress row is missing or dueDate <= today). ProgressRepository.countDueByDeck(visitorId, today) exists as the other, per-deck grouped alternative and is not used by the home page; findDueCardIds keeps the same due predicate and serves the study session.

**Alternatives:** HomeController calls ProgressRepository.countDueByDeck(visitorId, today) and merges the map per deck (allowed, but then cardCount and dueCount come from two different queries); HomeController loads each deck and asks ProgressRepository.findDueCardIds per deck (one query per deck, N+1)

**Why:** The developer asked for one of the two variants. The grouped deck query gives name, card count and due count in a single statement, so the home page keeps its one-query, sub-second behaviour of REQ-015-AC1 and the per-visitor isolation of REQ-005-AC3/AC4 without an N+1 pattern.

**Affects:** HomeController, DeckService, DeckRepository, ProgressRepository, ReviewProgress, Deck, SC-06, REQ-005-AC3, REQ-005-AC4

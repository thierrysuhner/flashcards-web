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

## D-006 — SQLite access from Node

**Chosen:** SQLite through the synchronous better-sqlite3 driver wrapped by one Database class with prepared statements and transactions.

**Alternatives:** node-sqlite3 with callbacks/promises; an ORM such as Sequelize

**Why:** Plain JavaScript without a query builder, one file database (REQ-014-AC2), and synchronous calls keep the server-rendered handlers simple and fast enough for REQ-015.

**Affects:** Database, DeckRepository, CardRepository, ProgressRepository, VisitorRepository, REQ-014, REQ-015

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

# Changelog

## C-006 — Due count per deck on home page

*2026-12-11 · new requirement*

**Request:** New requirement: on the home page, every deck shows how many of its cards are due today for this visitor (e.g. "3 due"), so a student sees where to study first. A deck with nothing due shows "nothing due".

| Artefact | What happened | Commits |
|---|---|---|
| requirements | updated: REQ-005-AC3 added, REQ-005-AC4 added, REQ-005 changed | b7f8fc9 |
| design | updated: use case UC-06 changed: description, method HomeController.showHome changed: contract changed; description changed, method DeckService.listDecks changed: listDecks(): List<Deck> → listDecks(visitorId: String, today: Date): List<Deck>; contract changed; description changed, attribute Deck.dueCount added, class ReviewProgress changed: use_case_ids, method ReviewProgress.isDue changed: contract changed and 10 more | f6cef7f |
| code | updated: src/deck-controller.js changed, src/deck-repository.js changed, src/deck-service.js changed, src/deck.js changed, src/home-controller.js changed, src/progress-repository.js changed and 1 more | c02f743 |
| tests | updated: tests/acceptance.test.js changed, tests/property.test.js changed, tests/system/uc06.system.test.js changed | 29cfd12 |

**Tests:** 73 passed, 0 failed.

## C-005 — The code does not return 404 where it must: unknown deck/card ids and study …

*2026-12-11 · bug report*

**Request:** Please add tests to tests/web.test.js for the 8 failing system tests, which show code bugs: an unknown deck must answer 404 on GET /decks/{id}/edit and POST /decks/{id}/cards (API-05, API-06), an unknown card 404 on POST /cards/{id}/edit and /cards/{id}/delete (API-07, API-08), and without a running session GET /decks/{id}/study/flip and POST /decks/{id}/study/answer answer 404 (API-12, API-13), also for an unknown deck. 403 stays only for a deck or card of another visitor. Then fix the code.

| Artefact | What happened | Commits |
|---|---|---|
| tests | updated: tests/system/uc06.system.test.js changed, tests/web.test.js changed | 35871b8 |
| code | updated: src/card-controller.js changed, src/main.js changed, src/study-controller.js changed | 361d9fa |

**Tests:** 70 passed, 0 failed.

## C-004 — POST /decks/{unknown id}/delete must answer 404 (API-04) and GET …

*2026-12-11 · bug report*

**Request:** Please add two tests to tests/web.test.js for the documented 404 answers of the API contract: POST /decks/{unknown id}/delete answers 404 (API-04), and GET /decks/{id}/study without a running session answers 404. The system tests show that the app answers 403 and a redirect instead.

| Artefact | What happened | Commits |
|---|---|---|
| tests | updated: tests/property.test.js changed, tests/web.test.js changed | 7e9e75f |
| code | updated: src/deck-controller.js changed, src/study-controller.js changed | b7a5477 |

**Tests:** 62 passed, 0 failed.

## C-003 — test_uc07_new_cards_are_all_due_in_first_session needs a design change

*2026-12-11 · design change*

**Request:** test_uc07_new_cards_are_all_due_in_first_session still fails, and the code can't fix it: **test_uc07_new_cards_are_all_due_in_first_session**: the design can't meet the requirement. What the requirement wants: cards the visitor has never studied have no progress row, so they must all be due immediately and be presented in the visitor's first study session of the deck. What happens instead: the session is built correctly — ProgressRepository.findDueCardIds returns every new card (no progress row) and StudySessionService.startSession puts those ids in the queue, so hasDueCards() is true. But the test drains the session with `const card = session.nextCard(); ... session.submitAnswer(card.id, true)`. StudySession.nextCard() returns a card ID, not a card object, so `card.id` is undefined. submitAnswer cannot find undefined in the queue, returns without removing anything, isFinished() never becomes true, and the test loops forever (hence the 240 s timeout). The same mismatch appears throughout the acceptance suite, which expects `nextCard()` to yield an object with `id`, `front` and `back` (for example test_uc03_edit_card_text_is_used_on_next_study). Why this is a design gap: the contracts say the session queue holds card IDs ("the queue holds only card ids of the deck ..."), and StudySession has neither a card repository nor card data as an attribute, so it has no way to return a Card object with front/back. StudyController also consumes nextCard() as an id (`cardRepository.findById(session.nextCard())`). The tests require nextCard() to produce the full card. That cannot be met with the design's classes as they are; it needs a design change rather than a code workaround (e.g. injecting a card repository / new constructor parameter into StudySession or StudySessionService and defining nextCard() to return the Card, with the controller and its callers updated to match). What the Architect has to change: decide and specify the shape of StudySession.nextCard() (card id or Card object) consistently for StudySession, StudySessionService.startSession and StudyController, and add the attribute/parameter (e.g. a card lookup/repository or a queue of Card objects) that lets StudySession return the Card object the tests expect. Once that contract is fixed, the endless loop disappears because submitAnswer will receive the right card id. The Bug Fixer found that the design can't meet the requirement.

| Artefact | What happened | Commits |
|---|---|---|
| design | updated: tech stack  changed: framework: Express on Node.js >= 22.5. The SQLite driver is Node's built-in node:sqlite, obtained with a dynamic load inside Database.open (never a top-level import). On Node 22.x every entry point (npm start, npm test and any test file that imports the storage layer directly) must run with --experimental-sqlite, provided through NODE_OPTIONS in the project's scripts; Node >= 23 needs no flag. → Express on Node.js >= 22.5. The SQLite driver is Node's built-in node:sqlite, available without any runtime flag from Node 22.5 on (verified on Node 22.23); no --experimental-sqlite flag is needed and no top-level import of node:sqlite exists. Database.checkRuntime verifies process.version at start-up, and Database.open obtains the module with a dynamic load., method App.start changed: contract changed, method StudyController.showCard changed: contract changed, method StudyController.flipCard changed: contract changed, method StudyController.answerCard changed: contract changed, relation StudyController → StudySession added: dependency and 40 more | 3001fdb |
| code | updated: src/card-repository.js changed, src/card.js changed, src/main.js changed, src/study-controller.js changed, src/study-session-service.js changed, src/study-session.js changed | 6ead538 |

**Tests:** 28 passed, 30 failed. Failing: test_uc07_session_contains_only_due_cards, test_uc07_no_due_card_gives_empty_due_session, test_uc08_knew_it_moves_level_2_to_3_due_in_7_days, test_uc08_knew_it_keeps_last_level_due_in_21_days, test_uc09_didnt_know_drops_level_to_0, and 25 more.

## C-002 — test_uc08_thirty_students_save_answers_in_parallel needs a design change

*2026-12-11 · design change · stopped*

**Request:** test_uc08_thirty_students_save_answers_in_parallel still fails, and the code can't fix it: The Bug Fixer tried 2 patch(es) for test_uc08_thirty_students_save_answers_in_parallel, but none made it pass without breaking another test, and it ran out of steps. Look at the test and the code in the Tests tab, ask again with a hint, or accept the failure with a reason. The symptom is a hang (240 s timeout) that survives two code patches and even a patch to tests/acceptance.test.js, which points to a contract in the design that cannot express concurrent saves — e.g., the save path specified for UC08 serializes on a lock/promise that never resolves when test_uc08_thirty_students_save_answers_in_parallel fires 30 saves at once, so any code-level fix deadlocks. The Architect should revise UC08's design (a non-blocking/concurrent save contract with defined completion), then the Developer implements it in src/main.js.

| Artefact | What happened | Commits |
|---|---|---|
| design | not updated (approved) |  |
| code | not updated (approved) |  |

**Tests:** The tests were stopped after 240 s. A test may be stuck in an endless loop, or the tests take longer than that. Where the run stood: tests/acceptance.test.js stopped at test_uc08_thirty_students_save_answers_in_parallel; no test of tests/property.test.js, tests/web.test.js ended (not started yet, or stuck in its first). Look for a loop in the test that stopped (or in the code it calls) whose end condition never holds. Failing: test_uc08_thirty_students_save_answers_in_parallel.
**Not finished:** tests still need updating and approval.

## C-001 — test_uc01_create_deck_is_stored needs a design change

*2026-12-10 · design change*

**Request:** test_uc01_create_deck_is_stored still fails, and the code can't fix it: **test_uc01_create_deck_is_stored**: the design can't meet the requirement. What the requirement wants: a visitor submits a new deck name and the deck is actually written to the database, so the test opens a real SQLite file, inserts a deck through DeckService/DeckRepository, and reads it back. What happened instead: the test never reaches the deck logic. Importing src/database.js loads the better-sqlite3 driver, and the test environment has no compiled native addon for it ("Could not locate the bindings file", listing paths under /workspace/node_modules/better-sqlite3/...). Database.open therefore throws before a single deck can be stored, and all 20 other database-backed tests fail the same way. Why: the storage layer is contracted to a native module that is not available/built in the run environment. This is not a logic error in DeckController.createDeck, DeckService.createDeck or DeckRepository.insert — their behavior already matches REQ-001-AC1. The design's Database class (filePath, connection; open, migrate, run, get, all, transaction) is fine in shape, but the design does not name a driver that the environment can actually load, and swapping the implementation to Node's built-in node:sqlite driver (removing the better-sqlite3 dependency) could not be completed: the verification run exceeded its time limit and the change was undone. No lasting patch is in place. What the Architect has to change: update the design's storage contract so Database is backed by a driver that exists in the runtime — e.g. mandate Node's built-in node:sqlite (DatabaseSync, with exec for PRAGMA/transactions) and drop better-sqlite3 from the project dependencies — or make the environment provide the compiled better-sqlite3 native binding. With that decision, Database.open/migrate/run/get/all/transaction can be implemented against the available driver and REQ-001-AC1 (and the other database-backed requirements) become testable. The Bug Fixer found that the design can't meet the requirement.

| Artefact | What happened | Commits |
|---|---|---|
| design | updated: tech stack  changed: framework: Express → Express on Node.js >= 22.5. The SQLite driver is Node's built-in node:sqlite, obtained with a dynamic load inside Database.open (never a top-level import). On Node 22.x every entry point (npm start, npm test and any test file that imports the storage layer directly) must run with --experimental-sqlite, provided through NODE_OPTIONS in the project's scripts; Node >= 23 needs no flag., database: SQLite → SQLite via Node's built-in node:sqlite module (DatabaseSync), no native addon, no better-sqlite3 anywhere in package.json, method App.start changed: contract changed; description changed, relation App → Database added: dependency, method DeckController.createDeck changed: contract changed, method DeckService.createDeck changed: contract changed, method DeckService.deleteDeck changed: contract changed and 21 more | 0193ead |
| code | updated: package.json changed, src/app.js changed, src/database.js changed, src/deck-repository.js changed | 2ce939b |

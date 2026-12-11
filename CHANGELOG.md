# Changelog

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

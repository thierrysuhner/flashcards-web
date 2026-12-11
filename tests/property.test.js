import { test, expect } from 'vitest';
import fc from 'fast-check';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';

import { buildApp } from '../src/main.js';
import { Database } from '../src/database.js';
import { DeckRepository } from '../src/deck-repository.js';
import { CardRepository } from '../src/card-repository.js';
import { ProgressRepository } from '../src/progress-repository.js';
import { VisitorRepository } from '../src/visitor-repository.js';
import { InputValidator, ValidationError } from '../src/input-validator.js';
import { DeckService } from '../src/deck-service.js';
import { CardService } from '../src/card-service.js';
import { ReviewProgress } from '../src/review-progress.js';

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------

function makeEnv(prefix, fileName = 'db.sqlite') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  const file = path.join(dir, fileName);
  const database = new Database(file);
  database.open(file);
  database.migrate();

  const deckRepository = new DeckRepository(database);
  const cardRepository = new CardRepository(database);
  const progressRepository = new ProgressRepository(database);
  const visitorRepository = new VisitorRepository(database);
  const inputValidator = new InputValidator(80, 200, 500);
  const deckService = new DeckService(
    deckRepository,
    cardRepository,
    progressRepository,
    inputValidator,
    database
  );
  const cardService = new CardService(
    cardRepository,
    deckService,
    progressRepository,
    inputValidator,
    database
  );

  return {
    dir,
    file,
    database,
    deckRepository,
    cardRepository,
    progressRepository,
    visitorRepository,
    inputValidator,
    deckService,
    cardService
  };
}

function openExistingEnv(dir, fileName) {
  const file = path.join(dir, fileName);
  const database = new Database(file);
  database.open(file);

  const deckRepository = new DeckRepository(database);
  const cardRepository = new CardRepository(database);
  const progressRepository = new ProgressRepository(database);
  const visitorRepository = new VisitorRepository(database);
  const inputValidator = new InputValidator(80, 200, 500);
  const deckService = new DeckService(
    deckRepository,
    cardRepository,
    progressRepository,
    inputValidator,
    database
  );
  const cardService = new CardService(
    cardRepository,
    deckService,
    progressRepository,
    inputValidator,
    database
  );

  return {
    dir,
    file,
    database,
    deckRepository,
    cardRepository,
    progressRepository,
    visitorRepository,
    inputValidator,
    deckService,
    cardService
  };
}

function ensureVisitor(ctx, id) {
  if (!ctx.visitorRepository.findById(id)) {
    ctx.visitorRepository.insert(id);
  }
  return id;
}

function createDeckId(ctx, name, ownerId) {
  ensureVisitor(ctx, ownerId);
  const created = ctx.deckService.createDeck(name, ownerId);
  if (created && typeof created === 'object' && created.id !== undefined) {
    return created.id;
  }
  if (created !== undefined && created !== null && typeof created !== 'object') {
    return created;
  }
  return ctx.deckService.listDecks(ownerId, new Date())[0].id;
}

function addCardId(ctx, deckId, ownerId, front, back, note = null) {
  const created = ctx.cardService.addCard(deckId, ownerId, front, back, note);
  if (created && typeof created === 'object' && created.id !== undefined) {
    return created.id;
  }
  if (typeof created === 'number' || typeof created === 'string') {
    return created;
  }
  const card = ctx.cardRepository.findByDeck(deckId).find((item) => item.front === front);
  return card ? card.id : null;
}

function deckCardCount(ctx, deckId, visitorId) {
  const deck = ctx.deckService
    .listDecks(visitorId, new Date())
    .find((item) => item.id === deckId);
  return deck ? deck.cardCount : undefined;
}

function saveProgress(ctx, visitorId, cardId, level, dueDate) {
  ensureVisitor(ctx, visitorId);
  ctx.progressRepository.save(new ReviewProgress(visitorId, cardId, level, dueDate));
}

function pad(value) {
  return String(value).padStart(2, '0');
}

function localDay(value) {
  return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
}

function utcDay(value) {
  return `${value.getUTCFullYear()}-${pad(value.getUTCMonth() + 1)}-${pad(value.getUTCDate())}`;
}

function dueStamp(progress) {
  if (!progress) return null;
  const value = progress.dueDate;
  if (value instanceof Date) {
    return [localDay(value), utcDay(value)].sort().join('|');
  }
  return String(value).slice(0, 10);
}

function visaCookie(response) {
  const raw = response.headers['set-cookie'];
  if (!raw) return null;
  const line = Array.isArray(raw) ? raw[0] : raw;
  const pair = line.split(';')[0];
  const separator = pair.indexOf('=');
  if (separator === -1) return null;
  return decodeURIComponent(pair.slice(separator + 1));
}

const visitorCookie = visaCookie;

function futureDate(days) {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Reads a single deck-list entry (the smallest block that contains the deck
// name) out of a server-rendered page, the way a browser would see it.
function stripTags(html) {
  return String(html)
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function listEntryFor(html, name) {
  const blockRe = /<(li|tr|div|article|section|p|td)\b[^>]*>([\s\S]*?)<\/\1>/gi;
  let best = null;
  let match;
  while ((match = blockRe.exec(String(html))) !== null) {
    const text = stripTags(match[2]);
    if (text.includes(name) && (best === null || text.length < best.length)) best = text;
  }
  if (best !== null) return best;
  const flat = stripTags(html);
  const at = flat.indexOf(name);
  if (at < 0) return null;
  return flat.slice(at, at + name.length + 40);
}

function cardCountIn(text) {
  if (!text) return null;
  const a = /(\d+)\s*cards?\b/i.exec(text);
  if (a) return Number(a[1]);
  const b = /cards?\s*[:=]?\s*(\d+)/i.exec(text);
  if (b) return Number(b[1]);
  return null;
}

// ---------------------------------------------------------------------------
// HomeController.showHome - deck list with per-visitor due counts
// ---------------------------------------------------------------------------

test(
  'test_uc06_home_renders_deck_list_with_due_counts_for_requesting_visitor',
  async () => {
    // Verifies: REQ-005-AC1, REQ-005-AC2, REQ-005-AC3, REQ-005-AC4, REQ-001-AC2, REQ-012-AC2
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flashcard-prop-home-'));
    const built = buildApp(path.join(dir, 'app.sqlite'));
    const app = typeof built === 'function' ? built : built.app;
    const ctx = openExistingEnv(dir, 'app.sqlite');

    const owner = 'prop-home-owner';
    ensureVisitor(ctx, owner);
    let counter = 0;

    await fc.assert(
      fc.asyncProperty(fc.integer({ min: 0, max: 365 }), async (days) => {
        counter += 1;

        // A fresh browser per property run: its cookie identifies one visitor.
        const requesterAgent = request.agent(app);
        const requesterFirstVisit = await requesterAgent.get('/');
        const requesterId = visaCookie(requesterFirstVisit);
        expect(requesterId).toBeTruthy();

        const otherAgent = request.agent(app);
        const otherFirstVisit = await otherAgent.get('/');
        const otherId = visaCookie(otherFirstVisit);
        expect(otherId).toBeTruthy();
        expect(otherId).not.toBe(requesterId);

        // Three decks whose due counts for the requesting visitor come from the
        // generated value, plus a deck this visitor never studied at all.
        const requesterDue = [days % 4, Math.floor(days / 4) % 4, (days * 3) % 4];
        const otherDue = [(days + 1) % 4, (days + 2) % 4, (days + 3) % 4];
        const decks = [];

        for (let index = 0; index < 3; index += 1) {
          const name = `HOME PROP ${counter} ${index} ${days}`;
          const deckId = createDeckId(ctx, name, owner);
          const cardIds = [];
          for (let cardIndex = 0; cardIndex < 3; cardIndex += 1) {
            cardIds.push(
              addCardId(
                ctx,
                deckId,
                owner,
                `hp-front-${counter}-${index}-${cardIndex}`,
                `hp-back-${counter}-${index}-${cardIndex}`,
                null
              )
            );
          }

          // Progress of the requesting visitor: exactly requesterDue[index]
          // cards are due today, the rest are due in the future.
          cardIds.forEach((cardId, cardIndex) => {
            const dueDate = cardIndex < requesterDue[index] ? new Date() : futureDate(3);
            saveProgress(ctx, requesterId, cardId, cardIndex % 5, dueDate);
          });

          // Another visitor studied the same cards with different due dates.
          cardIds.forEach((cardId, cardIndex) => {
            const dueDate = cardIndex < otherDue[index] ? new Date() : futureDate(5);
            saveProgress(ctx, otherId, cardId, cardIndex % 5, dueDate);
          });

          decks.push({ name, deckId, cardCount: 3, requesterDue: requesterDue[index], otherDue: otherDue[index] });
          await sleep(15); // keep "newest first" clear of a timestamp tie
        }

        // A deck the requesting visitor never studied: every card is due now.
        const neverName = `HOME PROP ${counter} NEVER ${days}`;
        const neverDeckId = createDeckId(ctx, neverName, owner);
        const neverCards = [
          addCardId(ctx, neverDeckId, owner, `hp-never-a-${counter}`, 'never-a', null),
          addCardId(ctx, neverDeckId, owner, `hp-never-b-${counter}`, 'never-b', null)
        ];
        // The other visitor has no card due in this deck.
        neverCards.forEach((cardId) => saveProgress(ctx, otherId, cardId, 1, futureDate(4)));
        decks.push({
          name: neverName,
          deckId: neverDeckId,
          cardCount: 2,
          requesterDue: 2,
          otherDue: 0
        });

        const home = await requesterAgent.get('/');
        expect(home.status).toBe(200);
        expect(home.headers['content-type']).toMatch(/text\/html/);

        // REQ-005-AC1 / REQ-001-AC2: every deck is listed newest first, with
        // its name and card count. The never-studied deck was created last.
        const positions = decks.map((deck) => home.text.indexOf(deck.name));
        positions.forEach((position, index) => {
          expect(position, `deck ${decks[index].name} on the home page`).toBeGreaterThan(-1);
        });
        for (let index = 0; index < positions.length - 1; index += 1) {
          // decks[] is in creation order (oldest first), so on a newest-first
          // page each newer deck must appear before the older one.
          expect(
            positions[index],
            `newest-first order at ${decks[index].name} / ${decks[index + 1].name}`
          ).toBeGreaterThan(positions[index + 1]);
        }

        for (const deck of decks) {
          const entry = listEntryFor(home.text, deck.name);
          expect(entry, `list entry for ${deck.name}: ${home.text.slice(0, 1200)}`).not.toBeNull();
          expect(entry).toContain(deck.name);
          expect(cardCountIn(entry), `card count for ${deck.name}: ${entry}`).toBe(deck.cardCount);

          if (deck.requesterDue === 0) {
            // REQ-005-AC4: no card due today for the requesting visitor.
            expect(entry, `nothing due for ${deck.name}: ${entry}`).toMatch(/nothing due/i);
          } else {
            // REQ-005-AC3: the requesting visitor's own due count.
            expect(entry, `${deck.requesterDue} due for ${deck.name}: ${entry}`).toMatch(
              new RegExp(`\\b${deck.requesterDue}\\s*due\\b`, 'i')
            );
          }

          // REQ-012-AC2: another visitor's due cards are not counted for this one.
          if (deck.otherDue !== deck.requesterDue) {
            expect(entry, `other visitor count leaked into ${deck.name}: ${entry}`).not.toMatch(
              new RegExp(`\\b${deck.otherDue}\\s*due\\b`, 'i')
            );
          }
        }

        // REQ-005-AC2: the list links to a deck and that page opens.
        expect(home.text).toContain(`/decks/${decks[0].deckId}`);
        const opened = await requesterAgent.get(`/decks/${decks[0].deckId}`);
        expect(opened.status).toBe(200);
        expect(opened.text).toContain(decks[0].name);

        // REQ-012-AC2: the second visitor sees their own due counts only.
        const otherHome = await otherAgent.get('/');
        expect(otherHome.status).toBe(200);
        for (const deck of decks) {
          const otherEntry = listEntryFor(otherHome.text, deck.name);
          expect(otherEntry, `list entry for ${deck.name} for the other visitor`).not.toBeNull();
          if (deck.otherDue === 0) {
            expect(otherEntry, `nothing due for the other visitor in ${deck.name}: ${otherEntry}`).toMatch(
              /nothing due/i
            );
          } else {
            expect(otherEntry, `${deck.otherDue} due for the other visitor in ${deck.name}: ${otherEntry}`).toMatch(
              new RegExp(`\\b${deck.otherDue}\\s*due\\b`, 'i')
            );
          }
        }

        return true;
      }),
      { seed: 42, numRuns: 100 }
    );
  },
  60000
);

// ---------------------------------------------------------------------------
// StudyController.startSession - due card selection (SC-07, SC-09)
// ---------------------------------------------------------------------------

test('test_uc07_start_session_presents_only_cards_due_now', async () => {
  // Verifies: REQ-006-AC1, REQ-006-AC2, REQ-017-AC1
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flashcard-prop-start-'));
  const built = buildApp(path.join(dir, 'app.sqlite'));
  const app = typeof built === 'function' ? built : built.app;
  const ctx = openExistingEnv(dir, 'app.sqlite');

  const owner = 'prop-study-owner';
  const deckId = createDeckId(ctx, 'Property Study Deck', owner);
  const dueCandidateId = addCardId(ctx, deckId, owner, 'dueword', 'dueback', null);
  const notDueId = addCardId(ctx, deckId, owner, 'laterword', 'laterback', null);

  // REQ-017-AC1: a visitor with no progress row at all has every card due.
  const freshAgent = request.agent(app);
  const freshHome = await freshAgent.get('/');
  expect(visitorCookie(freshHome)).toBeTruthy();
  await freshAgent.post(`/decks/${deckId}/study`);
  const freshPage = await freshAgent.get(`/decks/${deckId}/study`);
  expect(freshPage.status).toBe(200);
  expect(freshPage.text).not.toMatch(/no card is due today/i);
  expect(freshPage.text.includes('dueword') || freshPage.text.includes('laterword')).toBe(true);

  await fc.assert(
    fc.asyncProperty(fc.integer({ min: 0, max: 365 }), async (days) => {
      const agent = request.agent(app);
      const home = await agent.get('/');
      const visitorId = visitorCookie(home);
      expect(visitorId).toBeTruthy();

      // One card is due at the given offset (offset 0 means due today),
      // the other card is always far in the future.
      saveProgress(ctx, visitorId, dueCandidateId, 1, futureDate(days));
      saveProgress(ctx, visitorId, notDueId, 1, futureDate(days + 400));

      const started = await agent.post(`/decks/${deckId}/study`);
      expect([200, 302, 303]).toContain(started.status);

      const page = await agent.get(`/decks/${deckId}/study`);
      expect(page.status).toBe(200);

      if (days === 0) {
        // REQ-006-AC1: only the due card is presented, the not-due one is not.
        expect(page.text).not.toMatch(/no card is due today/i);
        expect(page.text).toContain('dueword');
        expect(page.text).not.toContain('laterword');
      } else {
        // REQ-006-AC2: nothing due -> message plus the "study all anyway" option.
        expect(page.text).toMatch(/no card is due today/i);
        expect(page.text).toMatch(/anyway/i);
      }
      return true;
    }),
    { seed: 42, numRuns: 100 }
  );
});

// ---------------------------------------------------------------------------
// Database.checkRuntime
// ---------------------------------------------------------------------------

test('test_uc06_check_runtime_accepts_supported_node_without_flags', () => {
  // Verifies: REQ-014-AC2
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flashcard-prop-runtime-'));
  const file = path.join(dir, 'runtime.sqlite');
  const execArgvDescriptor = Object.getOwnPropertyDescriptor(process, 'execArgv');

  fc.assert(
    fc.property(fc.integer({ min: 0, max: 365 }), (days) => {
      // On a supported runtime (Node >= 22.5) node:sqlite is unflagged, so no
      // execArgv or NODE_OPTIONS setting may make checkRuntime reject it.
      const execArgv =
        days % 3 === 0
          ? []
          : days % 3 === 1
            ? ['--experimental-sqlite']
            : ['--no-warnings', '--max-old-space-size=256'];
      const nodeOptions = days % 2 === 0 ? '' : '--experimental-sqlite --no-warnings';
      const previousNodeOptions = process.env.NODE_OPTIONS;

      try {
        Object.defineProperty(process, 'execArgv', {
          value: execArgv,
          configurable: true,
          writable: true
        });
        process.env.NODE_OPTIONS = nodeOptions;

        const database = new Database(file);
        expect(() => database.checkRuntime()).not.toThrow();
      } finally {
        if (execArgvDescriptor) Object.defineProperty(process, 'execArgv', execArgvDescriptor);
        if (previousNodeOptions === undefined) delete process.env.NODE_OPTIONS;
        else process.env.NODE_OPTIONS = previousNodeOptions;
      }
      return true;
    }),
    { seed: 42, numRuns: 100 }
  );
});

// ---------------------------------------------------------------------------
// Database.open
// ---------------------------------------------------------------------------

test('test_uc06_database_open_persists_decks_in_an_sqlite_file', () => {
  // Verifies: REQ-014-AC2, REQ-001-AC1
  fc.assert(
    fc.property(fc.integer({ min: 0, max: 365 }), (days) => {
      const dir = fs.mkdtempSync(
        path.join(os.tmpdir(), `flashcard-prop-open-${days}-`)
      );
      const file = path.join(dir, `data-${days}.sqlite`);
      const database = new Database(file);

      // The storage module is loaded dynamically inside open: importing it and
      // opening a fresh database file must never raise a bindings error.
      expect(() => database.open(file)).not.toThrow();
      database.migrate();

      const visitorId = `prop-open-visitor-${days}`;
      new VisitorRepository(database).insert(visitorId);
      const deckService = new DeckService(
        new DeckRepository(database),
        new CardRepository(database),
        new ProgressRepository(database),
        new InputValidator(80, 200, 500),
        database
      );

      const created = deckService.createDeck(`Opened Deck ${days}`, visitorId);
      const deckId =
        created && typeof created === 'object' && created.id !== undefined
          ? created.id
          : created;

      // The deck is written to the SQLite file named by the caller.
      const stored = new DeckRepository(database).findById(deckId);
      expect(stored).toBeTruthy();
      expect(stored.name).toBe(`Opened Deck ${days}`);
      expect(fs.existsSync(file)).toBe(true);
      expect(fs.statSync(file).size).toBeGreaterThan(0);

      // A second database instance on the same file sees the stored data.
      const reopened = new Database(file);
      expect(() => reopened.open(file)).not.toThrow();
      const again = new DeckRepository(reopened).findById(deckId);
      expect(again).toBeTruthy();
      expect(again.name).toBe(`Opened Deck ${days}`);
      return true;
    }),
    { seed: 42, numRuns: 100 }
  );
});

// ---------------------------------------------------------------------------
// DeckService.deleteDeck
// ---------------------------------------------------------------------------

test('test_uc05_delete_deck_removes_cards_and_progress_for_everyone', () => {
  // Verifies: REQ-004-AC1, REQ-004-AC2
  let counter = 0;
  fc.assert(
    fc.property(fc.integer({ min: 0, max: 365 }), (days) => {
      counter += 1;
      const ctx = makeEnv(`flashcard-prop-deldeck-${counter}-`);
      const owner = 'prop-deck-owner';
      const intruder = 'prop-deck-intruder';
      ensureVisitor(ctx, owner);
      ensureVisitor(ctx, intruder);

      const deckId = createDeckId(ctx, `Doomed Property Deck ${counter}`, owner);
      const firstCard = addCardId(ctx, deckId, owner, `front-a-${counter}`, 'back-a', null);
      const secondCard = addCardId(ctx, deckId, owner, `front-b-${counter}`, 'back-b', null);

      const studentA = `prop-student-a-${counter}`;
      const studentB = `prop-student-b-${counter}`;
      saveProgress(ctx, studentA, firstCard, days % 5, futureDate(days));
      saveProgress(ctx, studentA, secondCard, (days + 1) % 5, futureDate(days + 3));
      saveProgress(ctx, studentB, firstCard, (days + 2) % 5, futureDate(days + 7));

      // REQ-004-AC2: a visitor who is not the owner cannot delete the deck.
      expect(() => ctx.deckService.deleteDeck(deckId, intruder)).toThrow();
      expect(ctx.deckRepository.findById(deckId)).toBeTruthy();
      expect(ctx.cardRepository.findByDeck(deckId).length).toBe(2);
      expect(ctx.progressRepository.findByVisitorAndCard(studentA, firstCard)).toBeTruthy();

      // REQ-004-AC1: the owner deletes deck, cards and all their progress.
      ctx.deckService.deleteDeck(deckId, owner);

      expect(
        ctx.deckService.listDecks(owner, new Date()).find((deck) => deck.id === deckId)
      ).toBeFalsy();
      expect(ctx.deckRepository.findById(deckId)).toBeFalsy();
      expect(ctx.cardRepository.findByDeck(deckId).length).toBe(0);
      expect(ctx.progressRepository.findByVisitorAndCard(studentA, firstCard)).toBeFalsy();
      expect(ctx.progressRepository.findByVisitorAndCard(studentA, secondCard)).toBeFalsy();
      expect(ctx.progressRepository.findByVisitorAndCard(studentB, firstCard)).toBeFalsy();
      return true;
    }),
    { seed: 42, numRuns: 100 }
  );
});

// ---------------------------------------------------------------------------
// CardService.addCard
// ---------------------------------------------------------------------------

test('test_uc02_add_card_validates_text_and_increments_card_count', () => {
  // Verifies: REQ-002-AC1, REQ-002-AC2, REQ-016-AC2, REQ-016-AC3, REQ-016-AC4
  let counter = 0;
  fc.assert(
    fc.property(fc.integer({ min: 0, max: 365 }), (days) => {
      counter += 1;
      const ctx = makeEnv(`flashcard-prop-addcard-${counter}-`);
      const owner = 'prop-card-owner';
      const deckId = createDeckId(ctx, `Property Card Deck ${counter}`, owner);

      const frontLength = days % 202;
      const backLength = (days * 7) % 202;
      const front = 'f'.repeat(frontLength);
      const back = 'b'.repeat(backLength);

      // REQ-016-AC4: a note longer than 500 characters is rejected.
      if (days % 4 === 0) {
        expect(() =>
          ctx.cardService.addCard(deckId, owner, 'hola', 'hello', 'n'.repeat(501))
        ).toThrow(ValidationError);
        expect(ctx.cardRepository.findByDeck(deckId).length).toBe(0);
        expect(deckCardCount(ctx, deckId, owner)).toBe(0);
        return true;
      }

      const tooLong = frontLength > 200 || backLength > 200;
      const empty = frontLength === 0 || backLength === 0;

      // REQ-002-AC2 / REQ-016-AC2: empty or over-long front or back is rejected.
      if (tooLong || empty) {
        expect(() => ctx.cardService.addCard(deckId, owner, front, back, null)).toThrow(
          ValidationError
        );
        expect(ctx.cardRepository.findByDeck(deckId).length).toBe(0);
        expect(deckCardCount(ctx, deckId, owner)).toBe(0);
        return true;
      }

      // REQ-002-AC1: the card is saved and counts towards the deck's card count.
      ctx.cardService.addCard(deckId, owner, front, back, null);
      const cards = ctx.cardRepository.findByDeck(deckId);
      expect(cards.length).toBe(1);
      expect(cards[0].front.length).toBe(frontLength);
      expect(cards[0].back.length).toBe(backLength);
      expect(deckCardCount(ctx, deckId, owner)).toBe(1);
      return true;
    }),
    { seed: 42, numRuns: 100 }
  );

  // REQ-016-AC3: exactly 200 characters on both sides, no note, is saved.
  const boundary = makeEnv('flashcard-prop-addcard-boundary-');
  const boundaryOwner = 'prop-card-boundary-owner';
  const boundaryDeck = createDeckId(boundary, 'Boundary Card Deck', boundaryOwner);
  boundary.cardService.addCard(
    boundaryDeck,
    boundaryOwner,
    'f'.repeat(200),
    'b'.repeat(200),
    null
  );
  const boundaryCards = boundary.cardRepository.findByDeck(boundaryDeck);
  expect(boundaryCards.length).toBe(1);
  expect(boundaryCards[0].front.length).toBe(200);
  expect(boundaryCards[0].back.length).toBe(200);
});

// ---------------------------------------------------------------------------
// InputValidator.validateDeckName
// ---------------------------------------------------------------------------

test('test_uc01_deck_name_length_limit_is_enforced', () => {
  // Verifies: REQ-016-AC1
  const validator = new InputValidator(80, 200, 500);
  fc.assert(
    fc.property(fc.integer({ min: 0, max: 365 }), (days) => {
      const length = days % 82; // 0..81
      const name = 'x'.repeat(length);

      if (length > 80) {
        expect(() => validator.validateDeckName(name)).toThrow(ValidationError);
        expect(() => validator.validateDeckName(name)).toThrow(/80/);
      } else if (length > 0) {
        expect(() => validator.validateDeckName(name)).not.toThrow();
      }
      return true;
    }),
    { seed: 42, numRuns: 100 }
  );

  // REQ-016-AC1: 81 characters is rejected, 80 is accepted.
  expect(() => validator.validateDeckName('x'.repeat(81))).toThrow(ValidationError);
  expect(() => validator.validateDeckName('x'.repeat(80))).not.toThrow();
});

// ---------------------------------------------------------------------------
// InputValidator.validateCardInput
// ---------------------------------------------------------------------------

test('test_uc02_card_input_limits_are_enforced', () => {
  // Verifies: REQ-002-AC2, REQ-016-AC2, REQ-016-AC3, REQ-016-AC4
  const validator = new InputValidator(80, 200, 500);
  fc.assert(
    fc.property(fc.integer({ min: 0, max: 365 }), (days) => {
      const front = 'f'.repeat(days % 202);
      const back = 'b'.repeat((days * 3) % 202);
      const note = days % 5 === 0 ? 'n'.repeat(501) : 'n'.repeat(days % 501);

      const invalid =
        front.length === 0 ||
        back.length === 0 ||
        front.length > 200 ||
        back.length > 200 ||
        note.length > 500;

      if (invalid) {
        expect(() => validator.validateCardInput(front, back, note)).toThrow(ValidationError);
      } else {
        expect(() => validator.validateCardInput(front, back, note)).not.toThrow();
      }
      return true;
    }),
    { seed: 42, numRuns: 100 }
  );

  // REQ-016-AC3: 200 characters on both sides with no note is accepted.
  expect(() => validator.validateCardInput('f'.repeat(200), 'b'.repeat(200), null)).not.toThrow();
  // REQ-016-AC2: an empty side is rejected.
  expect(() => validator.validateCardInput('', 'b', null)).toThrow(ValidationError);
});

// ---------------------------------------------------------------------------
// ProgressRepository.save
// ---------------------------------------------------------------------------

test('test_uc08_saving_progress_never_touches_other_visitors_rows', () => {
  // Verifies: REQ-008-AC1, REQ-009-AC1, REQ-018-AC1, REQ-018-AC2, REQ-015-AC2
  const ctx = makeEnv('flashcard-prop-save-');
  const owner = 'prop-progress-owner';
  const deckId = createDeckId(ctx, 'Shared Progress Deck', owner);
  const firstCard = addCardId(ctx, deckId, owner, 'hola', 'hello', null);
  const secondCard = addCardId(ctx, deckId, owner, 'adios', 'goodbye', null);

  let counter = 0;
  fc.assert(
    fc.property(fc.integer({ min: 0, max: 365 }), (days) => {
      counter += 1;
      const studentA = `prop-progress-a-${counter}`;
      const studentB = `prop-progress-b-${counter}`;

      saveProgress(ctx, studentA, firstCard, 0, futureDate(days));
      saveProgress(ctx, studentA, secondCard, 1, futureDate(days + 1));
      saveProgress(ctx, studentB, firstCard, days % 5, futureDate(days + 2));
      saveProgress(ctx, studentB, secondCard, (days + 1) % 5, futureDate(days + 3));

      const beforeBFirst = ctx.progressRepository.findByVisitorAndCard(studentB, firstCard);
      const beforeBSecond = ctx.progressRepository.findByVisitorAndCard(studentB, secondCard);
      const beforeASecond = ctx.progressRepository.findByVisitorAndCard(studentA, secondCard);
      const beforeBFirstStamp = dueStamp(beforeBFirst);
      const beforeBSecondStamp = dueStamp(beforeBSecond);
      const beforeASecondStamp = dueStamp(beforeASecond);
      const beforeBFirstLevel = beforeBFirst.level;
      const beforeBSecondLevel = beforeBSecond.level;
      const beforeASecondLevel = beforeASecond.level;
      expect(beforeBFirst).toBeTruthy();

      // Save a new progress row for visitor A on the first card only.
      const newLevel = (days + 2) % 5;
      ctx.progressRepository.save(new ReviewProgress(studentA, firstCard, newLevel, futureDate(days + 9)));

      const afterA = ctx.progressRepository.findByVisitorAndCard(studentA, firstCard);
      expect(afterA).toBeTruthy();
      expect(afterA.level).toBe(newLevel);

      // Rows of the other visitor and of the other card are untouched.
      const afterBFirst = ctx.progressRepository.findByVisitorAndCard(studentB, firstCard);
      const afterBSecond = ctx.progressRepository.findByVisitorAndCard(studentB, secondCard);
      const afterASecond = ctx.progressRepository.findByVisitorAndCard(studentA, secondCard);
      expect(afterBFirst.level).toBe(beforeBFirstLevel);
      expect(dueStamp(afterBFirst)).toBe(beforeBFirstStamp);
      expect(afterBSecond.level).toBe(beforeBSecondLevel);
      expect(dueStamp(afterBSecond)).toBe(beforeBSecondStamp);
      expect(afterASecond.level).toBe(beforeASecondLevel);
      expect(dueStamp(afterASecond)).toBe(beforeASecondStamp);
      return true;
    }),
    { seed: 42, numRuns: 100 }
  );
});

// ---------------------------------------------------------------------------
// ProgressRepository.deleteByCard
// ---------------------------------------------------------------------------

test('test_uc04_delete_by_card_removes_progress_of_every_visitor', () => {
  // Verifies: REQ-013-AC2
  const ctx = makeEnv('flashcard-prop-delcard-');
  const owner = 'prop-delcard-owner';
  const deckId = createDeckId(ctx, 'Card Delete Deck', owner);
  const doomedCard = addCardId(ctx, deckId, owner, 'borrame', 'delete me', null);
  const keptCard = addCardId(ctx, deckId, owner, 'quedate', 'stay', null);
  const otherDeck = createDeckId(ctx, 'Other Delete Deck', owner);
  const otherCard = addCardId(ctx, otherDeck, owner, 'otro', 'other', null);

  let counter = 0;
  fc.assert(
    fc.property(fc.integer({ min: 0, max: 365 }), (days) => {
      counter += 1;
      const visitors = [0, 1, 2, 3].map((index) => `prop-delcard-visitor-${counter}-${index}`);
      visitors.forEach((visitorId, index) => {
        saveProgress(ctx, visitorId, doomedCard, (days + index) % 5, futureDate(days + index));
        saveProgress(ctx, visitorId, keptCard, (days + index + 1) % 5, futureDate(days + index + 1));
        saveProgress(ctx, visitorId, otherCard, (days + index + 2) % 5, futureDate(days + index + 2));
      });

      expect(ctx.progressRepository.findByVisitorAndCard(visitors[0], doomedCard)).toBeTruthy();

      ctx.progressRepository.deleteByCard(doomedCard);

      visitors.forEach((visitorId) => {
        expect(ctx.progressRepository.findByVisitorAndCard(visitorId, doomedCard)).toBeFalsy();
        expect(ctx.progressRepository.findByVisitorAndCard(visitorId, keptCard)).toBeTruthy();
        expect(ctx.progressRepository.findByVisitorAndCard(visitorId, otherCard)).toBeTruthy();
      });
      return true;
    }),
    { seed: 42, numRuns: 100 }
  );
});

// ---------------------------------------------------------------------------
// ProgressRepository.deleteByDeck
// ---------------------------------------------------------------------------

test('test_uc05_delete_by_deck_removes_progress_of_every_visitor', () => {
  // Verifies: REQ-004-AC1
  const ctx = makeEnv('flashcard-prop-delbydeck-');
  const owner = 'prop-delbydeck-owner';
  const doomedDeck = createDeckId(ctx, 'Deck Progress Deck', owner);
  const deckCardOne = addCardId(ctx, doomedDeck, owner, 'uno', 'one', null);
  const deckCardTwo = addCardId(ctx, doomedDeck, owner, 'dos', 'two', null);
  const survivorDeck = createDeckId(ctx, 'Survivor Progress Deck', owner);
  const survivorCard = addCardId(ctx, survivorDeck, owner, 'tres', 'three', null);

  let counter = 0;
  fc.assert(
    fc.property(fc.integer({ min: 0, max: 365 }), (days) => {
      counter += 1;
      const visitors = [0, 1, 2].map((index) => `prop-delbydeck-visitor-${counter}-${index}`);
      visitors.forEach((visitorId, index) => {
        saveProgress(ctx, visitorId, deckCardOne, (days + index) % 5, futureDate(days + index));
        saveProgress(ctx, visitorId, deckCardTwo, (days + index + 1) % 5, futureDate(days + index + 1));
        saveProgress(ctx, visitorId, survivorCard, (days + index + 2) % 5, futureDate(days + index + 2));
      });

      expect(ctx.progressRepository.findByVisitorAndCard(visitors[0], deckCardOne)).toBeTruthy();

      ctx.progressRepository.deleteByDeck(doomedDeck);

      visitors.forEach((visitorId) => {
        expect(ctx.progressRepository.findByVisitorAndCard(visitorId, deckCardOne)).toBeFalsy();
        expect(ctx.progressRepository.findByVisitorAndCard(visitorId, deckCardTwo)).toBeFalsy();
        expect(ctx.progressRepository.findByVisitorAndCard(visitorId, survivorCard)).toBeTruthy();
      });
      return true;
    }),
    { seed: 42, numRuns: 100 }
  );
});

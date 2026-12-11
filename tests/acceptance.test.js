import { test, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { Database } from '../src/database.js';
import { DeckRepository } from '../src/deck-repository.js';
import { CardRepository } from '../src/card-repository.js';
import { ProgressRepository } from '../src/progress-repository.js';
import { VisitorRepository } from '../src/visitor-repository.js';
import { InputValidator, ValidationError } from '../src/input-validator.js';
import { DeckService, OwnershipError } from '../src/deck-service.js';
import { CardService } from '../src/card-service.js';
import { ReviewScheduler } from '../src/review-scheduler.js';
import { StudySessionService } from '../src/study-session-service.js';
import { ReviewProgress } from '../src/review-progress.js';

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------

function openDatabase(file, migrate) {
  const database = new Database(file);
  database.open(file);
  if (migrate) database.migrate();
  return database;
}

function makeEnv() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flashcard-accept-'));
  const file = path.join(dir, 'test.sqlite');
  const database = openDatabase(file, true);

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
  const reviewScheduler = new ReviewScheduler([1, 3, 7, 21], 4);
  const studyService = new StudySessionService(
    progressRepository,
    cardRepository,
    reviewScheduler,
    deckRepository,
    5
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
    cardService,
    reviewScheduler,
    studyService
  };
}

function ensureVisitor(ctx, id) {
  if (!ctx.visitorRepository.findById(id)) {
    ctx.visitorRepository.insert(id);
  }
  return id;
}

function today() {
  return new Date();
}

function createDeckId(ctx, name, ownerId) {
  ensureVisitor(ctx, ownerId);
  const created = ctx.deckService.createDeck(name, ownerId);
  if (created && typeof created === 'object' && created.id !== undefined) {
    return created.id;
  }
  if (created !== undefined && created !== null) {
    return created;
  }
  const decks = ctx.deckService.listDecks(ownerId, today());
  return decks[0].id;
}

function findCardByFront(ctx, deckId, front) {
  return ctx.cardRepository.findByDeck(deckId).find((card) => card.front === front);
}

function addCardId(ctx, deckId, ownerId, front, back, note = null) {
  const created = ctx.cardService.addCard(deckId, ownerId, front, back, note);
  if (created && typeof created === 'object' && created.id !== undefined) {
    return created.id;
  }
  if (typeof created === 'number' || typeof created === 'string') {
    return created;
  }
  return findCardByFront(ctx, deckId, front).id;
}

function beginSession(ctx, deckId, visitorId, includeAllCards = false) {
  ctx.studyService.startSession(deckId, visitorId, includeAllCards);
  return ctx.studyService.getSession(deckId, visitorId);
}

function saveProgress(ctx, visitorId, cardId, level, dueDate) {
  ctx.progressRepository.save(new ReviewProgress(visitorId, cardId, level, dueDate));
}

function dueInDays(days) {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000);
}

function dueAgo(days) {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000);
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

function expectedDueDays(days) {
  const now = new Date();
  const local = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days);
  const utc = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + days));
  return new Set([localDay(local), utcDay(utc)]);
}

function actualDueDays(value) {
  if (value instanceof Date) {
    return [localDay(value), utcDay(value)];
  }
  return [String(value).slice(0, 10)];
}

function expectDueIn(progress, days) {
  const expected = expectedDueDays(days);
  const actual = actualDueDays(progress.dueDate);
  expect(actual.some((option) => expected.has(option))).toBe(true);
}

function dueKey(progress) {
  return actualDueDays(progress.dueDate).sort().join('|');
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// ---------------------------------------------------------------------------
// REQ-001 create a deck
// ---------------------------------------------------------------------------

test('test_uc01_create_deck_is_stored', () => {
  // Verifies: REQ-001-AC1
  const ctx = makeEnv();
  const owner = 'visitor-owner-1';
  const deckId = createDeckId(ctx, 'Spanish Basics', owner);

  const stored = ctx.deckRepository.findById(deckId);
  expect(stored).toBeTruthy();
  expect(stored.name).toBe('Spanish Basics');
});

test('test_uc01_newest_deck_is_listed_first', async () => {
  // Verifies: REQ-001-AC2
  const ctx = makeEnv();
  const owner = 'visitor-owner-2';
  createDeckId(ctx, 'Older Deck', owner);
  await sleep(15);
  createDeckId(ctx, 'Newest Deck', owner);

  const decks = ctx.deckService.listDecks(owner, today());
  expect(decks.length).toBe(2);
  expect(decks[0].name).toBe('Newest Deck');
});

// ---------------------------------------------------------------------------
// REQ-002 add cards
// ---------------------------------------------------------------------------

test('test_uc02_add_card_without_note_increments_card_count', () => {
  // Verifies: REQ-002-AC1
  const ctx = makeEnv();
  const owner = 'visitor-owner-3';
  const deckId = createDeckId(ctx, 'Deck With Cards', owner);

  addCardId(ctx, deckId, owner, 'hola', 'hello', null);

  const deck = ctx.deckService.listDecks(owner, today()).find((item) => item.id === deckId);
  expect(deck.cardCount).toBe(1);
});

test('test_uc02_add_card_with_empty_front_is_rejected', () => {
  // Verifies: REQ-002-AC2
  const ctx = makeEnv();
  const owner = 'visitor-owner-4';
  const deckId = createDeckId(ctx, 'Deck Rejecting Empty', owner);

  expect(() => ctx.cardService.addCard(deckId, owner, '', 'hello', null)).toThrow(
    ValidationError
  );
  expect(ctx.cardRepository.findByDeck(deckId).length).toBe(0);
});

test('test_uc02_add_card_with_empty_back_is_rejected', () => {
  // Verifies: REQ-002-AC2
  const ctx = makeEnv();
  const owner = 'visitor-owner-5';
  const deckId = createDeckId(ctx, 'Deck Rejecting Empty Back', owner);

  expect(() => ctx.cardService.addCard(deckId, owner, 'hola', '', null)).toThrow(
    ValidationError
  );
  expect(ctx.cardRepository.findByDeck(deckId).length).toBe(0);
});

test('test_uc02_card_keeps_optional_note', () => {
  // Verifies: REQ-002-AC3
  const ctx = makeEnv();
  const owner = 'visitor-owner-6';
  const deckId = createDeckId(ctx, 'Deck With Notes', owner);

  addCardId(ctx, deckId, owner, 'hola', 'hello', 'A greeting');

  const card = findCardByFront(ctx, deckId, 'hola');
  expect(card.note).toBe('A greeting');
  expect(card.hasNote()).toBe(true);
});

// ---------------------------------------------------------------------------
// REQ-003 edit and delete cards
// ---------------------------------------------------------------------------

test('test_uc03_edit_card_text_is_used_on_next_study', () => {
  // Verifies: REQ-003-AC1
  const ctx = makeEnv();
  const owner = 'visitor-owner-7';
  const deckId = createDeckId(ctx, 'Editable Deck', owner);
  const cardId = addCardId(ctx, deckId, owner, 'hola', 'hello', null);

  ctx.cardService.updateCard(cardId, owner, 'adios', 'goodbye', null);

  const session = beginSession(ctx, deckId, owner);
  const card = session.nextCard();
  expect(card.id).toBe(cardId);
  expect(card.front).toBe('adios');
  expect(card.back).toBe('goodbye');
});

test('test_uc03_non_owner_cannot_edit_card', () => {
  // Verifies: REQ-003-AC2
  const ctx = makeEnv();
  const owner = 'visitor-owner-8';
  const intruder = 'visitor-intruder-8';
  const deckId = createDeckId(ctx, 'Private Deck', owner);
  const cardId = addCardId(ctx, deckId, owner, 'hola', 'hello', null);

  expect(() => ctx.deckService.requireOwner(deckId, intruder)).toThrow(OwnershipError);
  expect(() => ctx.cardService.updateCard(cardId, intruder, 'hacked', 'hacked', null)).toThrow();

  const card = ctx.cardRepository.findById(cardId);
  expect(card.front).toBe('hola');
  expect(card.back).toBe('hello');
});

test('test_uc04_delete_card_removes_it', () => {
  // Verifies: REQ-003
  const ctx = makeEnv();
  const owner = 'visitor-owner-9';
  const deckId = createDeckId(ctx, 'Deck To Prune', owner);
  const cardId = addCardId(ctx, deckId, owner, 'hola', 'hello', null);

  ctx.cardService.deleteCard(cardId, owner);

  expect(ctx.cardRepository.findById(cardId)).toBeFalsy();
  expect(ctx.cardRepository.findByDeck(deckId).length).toBe(0);
});

// ---------------------------------------------------------------------------
// REQ-004 delete a deck
// ---------------------------------------------------------------------------

test('test_uc05_delete_deck_removes_deck_and_cards', () => {
  // Verifies: REQ-004-AC1
  const ctx = makeEnv();
  const owner = 'visitor-owner-10';
  const deckId = createDeckId(ctx, 'Deck To Delete', owner);
  addCardId(ctx, deckId, owner, 'hola', 'hello', null);

  ctx.deckService.deleteDeck(deckId, owner);

  expect(ctx.deckService.listDecks(owner, today()).find((deck) => deck.id === deckId)).toBeFalsy();
  expect(ctx.cardRepository.findByDeck(deckId).length).toBe(0);
});

test('test_uc05_non_owner_cannot_delete_deck', () => {
  // Verifies: REQ-004-AC2
  const ctx = makeEnv();
  const owner = 'visitor-owner-11';
  const intruder = 'visitor-intruder-11';
  const deckId = createDeckId(ctx, 'Protected Deck', owner);

  expect(() => ctx.deckService.deleteDeck(deckId, intruder)).toThrow();

  expect(ctx.deckRepository.findById(deckId)).toBeTruthy();
});

// ---------------------------------------------------------------------------
// REQ-005 home page deck list
// ---------------------------------------------------------------------------

test('test_uc06_deck_list_shows_name_and_card_count_newest_first', async () => {
  // Verifies: REQ-005-AC1
  const ctx = makeEnv();
  const owner = 'visitor-owner-12';
  const olderId = createDeckId(ctx, 'Older Listed Deck', owner);
  addCardId(ctx, olderId, owner, 'uno', 'one', null);
  addCardId(ctx, olderId, owner, 'dos', 'two', null);
  await sleep(15);
  const newerId = createDeckId(ctx, 'Newer Listed Deck', owner);

  const decks = ctx.deckService.listDecks(owner, today());
  expect(decks[0].id).toBe(newerId);
  expect(decks[0].cardCount).toBe(0);
  const older = decks.find((deck) => deck.id === olderId);
  expect(older).toBeTruthy();
  expect(older.name).toBe('Older Listed Deck');
  expect(older.cardCount).toBe(2);
});

test('test_uc06_home_shows_due_count_per_deck', () => {
  // Verifies: REQ-005-AC3
  const ctx = makeEnv();
  const visitor = 'visitor-due-count';
  const other = 'visitor-due-count-other';
  ensureVisitor(ctx, visitor);
  ensureVisitor(ctx, other);

  const deckId = createDeckId(ctx, 'Due Count Deck', visitor);
  for (let index = 0; index < 3; index += 1) {
    const cardId = addCardId(ctx, deckId, visitor, `due-${index}`, `back-${index}`, null);
    saveProgress(ctx, visitor, cardId, 1, dueInDays(0));
  }

  // The fourth card is not due for this visitor, even though it is due for
  // another visitor: only the requesting visitor's due cards may be counted.
  const otherOnlyDueId = addCardId(ctx, deckId, visitor, 'other-due', 'other-back', null);
  saveProgress(ctx, visitor, otherOnlyDueId, 1, dueInDays(2));
  saveProgress(ctx, other, otherOnlyDueId, 1, dueInDays(0));

  // A deck the visitor never studied counts all of its cards as due.
  const neverStudiedDeckId = createDeckId(ctx, 'Never Studied Due Deck', visitor);
  addCardId(ctx, neverStudiedDeckId, visitor, 'nueva', 'new', null);
  addCardId(ctx, neverStudiedDeckId, visitor, 'otra', 'another', null);

  const decks = ctx.deckService.listDecks(visitor, today());
  const deck = decks.find((item) => item.id === deckId);
  expect(deck).toBeTruthy();
  expect(deck.dueCount).toBe(3);

  const neverStudied = decks.find((item) => item.id === neverStudiedDeckId);
  expect(neverStudied).toBeTruthy();
  expect(neverStudied.dueCount).toBe(2);
});

test('test_uc06_home_shows_nothing_due_when_no_card_is_due', () => {
  // Verifies: REQ-005-AC4
  const ctx = makeEnv();
  const visitor = 'visitor-nothing-due';
  const other = 'visitor-nothing-due-other';
  ensureVisitor(ctx, visitor);
  ensureVisitor(ctx, other);

  const deckId = createDeckId(ctx, 'Nothing Due Count Deck', visitor);
  const firstId = addCardId(ctx, deckId, visitor, 'uno', 'one', null);
  const secondId = addCardId(ctx, deckId, visitor, 'dos', 'two', null);

  // Nothing is due for the requesting visitor ...
  saveProgress(ctx, visitor, firstId, 2, dueInDays(3));
  saveProgress(ctx, visitor, secondId, 1, dueInDays(1));
  // ... while both cards are due today for another visitor.
  saveProgress(ctx, other, firstId, 1, dueInDays(0));
  saveProgress(ctx, other, secondId, 1, dueInDays(0));

  const forVisitor = ctx.deckService.listDecks(visitor, today()).find((item) => item.id === deckId);
  expect(forVisitor).toBeTruthy();
  expect(forVisitor.dueCount).toBe(0);

  const forOther = ctx.deckService.listDecks(other, today()).find((item) => item.id === deckId);
  expect(forOther).toBeTruthy();
  expect(forOther.dueCount).toBe(2);
});

// ---------------------------------------------------------------------------
// REQ-006 study session card selection
// ---------------------------------------------------------------------------

test('test_uc07_session_contains_only_due_cards', () => {
  // Verifies: REQ-006-AC1
  const ctx = makeEnv();
  const visitor = 'visitor-student-1';
  ensureVisitor(ctx, visitor);
  const deckId = createDeckId(ctx, 'Mixed Due Deck', visitor);
  const dueId = addCardId(ctx, deckId, visitor, 'hola', 'hello', null);
  const notDueId = addCardId(ctx, deckId, visitor, 'adios', 'goodbye', null);
  saveProgress(ctx, visitor, notDueId, 1, dueInDays(1));

  const session = beginSession(ctx, deckId, visitor);
  const card = session.nextCard();
  expect(card).toBeTruthy();
  expect(card.id).toBe(dueId);

  ctx.studyService.answerCard(deckId, visitor, card.id, true);
  expect(session.isFinished()).toBe(true);
  expect(session.nextCard()).toBeFalsy();
});

test('test_uc07_no_due_card_gives_empty_due_session', () => {
  // Verifies: REQ-006-AC2
  const ctx = makeEnv();
  const visitor = 'visitor-student-2';
  ensureVisitor(ctx, visitor);
  const deckId = createDeckId(ctx, 'Nothing Due Deck', visitor);
  const cardId = addCardId(ctx, deckId, visitor, 'hola', 'hello', null);
  saveProgress(ctx, visitor, cardId, 1, dueInDays(1));

  const session = beginSession(ctx, deckId, visitor);
  expect(session.hasDueCards()).toBe(false);
  expect(session.nextCard()).toBeFalsy();
});

// ---------------------------------------------------------------------------
// REQ-008 review schedule on "knew it"
// ---------------------------------------------------------------------------

test('test_uc08_knew_it_moves_level_0_to_1_due_tomorrow', () => {
  // Verifies: REQ-008-AC1, REQ-017-AC2
  const ctx = makeEnv();
  const visitor = 'visitor-student-3';
  ensureVisitor(ctx, visitor);
  const deckId = createDeckId(ctx, 'Level Zero Deck', visitor);
  const cardId = addCardId(ctx, deckId, visitor, 'hola', 'hello', null);

  const session = beginSession(ctx, deckId, visitor);
  const card = session.nextCard();
  expect(card.id).toBe(cardId);
  ctx.studyService.answerCard(deckId, visitor, card.id, true);

  const progress = ctx.progressRepository.findByVisitorAndCard(visitor, cardId);
  expect(progress).toBeTruthy();
  expect(progress.level).toBe(1);
  expectDueIn(progress, 1);
});

test('test_uc08_knew_it_moves_level_2_to_3_due_in_7_days', () => {
  // Verifies: REQ-008-AC2
  const ctx = makeEnv();
  const visitor = 'visitor-student-4';
  ensureVisitor(ctx, visitor);
  const deckId = createDeckId(ctx, 'Level Two Deck', visitor);
  const cardId = addCardId(ctx, deckId, visitor, 'hola', 'hello', null);
  saveProgress(ctx, visitor, cardId, 2, dueAgo(2));

  const session = beginSession(ctx, deckId, visitor);
  const card = session.nextCard();
  expect(card.id).toBe(cardId);
  ctx.studyService.answerCard(deckId, visitor, cardId, true);

  const progress = ctx.progressRepository.findByVisitorAndCard(visitor, cardId);
  expect(progress.level).toBe(3);
  expectDueIn(progress, 7);
});

test('test_uc08_knew_it_keeps_last_level_due_in_21_days', () => {
  // Verifies: REQ-008-AC3
  const ctx = makeEnv();
  const visitor = 'visitor-student-5';
  ensureVisitor(ctx, visitor);
  const deckId = createDeckId(ctx, 'Top Level Deck', visitor);
  const cardId = addCardId(ctx, deckId, visitor, 'hola', 'hello', null);
  saveProgress(ctx, visitor, cardId, 4, dueAgo(2));

  const session = beginSession(ctx, deckId, visitor);
  const card = session.nextCard();
  expect(card.id).toBe(cardId);
  ctx.studyService.answerCard(deckId, visitor, cardId, true);

  const progress = ctx.progressRepository.findByVisitorAndCard(visitor, cardId);
  expect(progress.level).toBe(4);
  expectDueIn(progress, 21);
});

// ---------------------------------------------------------------------------
// REQ-009 review schedule on "didn't know it"
// ---------------------------------------------------------------------------

test('test_uc09_didnt_know_drops_level_to_0', () => {
  // Verifies: REQ-009-AC1
  const ctx = makeEnv();
  const visitor = 'visitor-student-6';
  ensureVisitor(ctx, visitor);
  const deckId = createDeckId(ctx, 'Drop Level Deck', visitor);
  const cardId = addCardId(ctx, deckId, visitor, 'hola', 'hello', null);
  saveProgress(ctx, visitor, cardId, 3, dueAgo(2));

  const session = beginSession(ctx, deckId, visitor);
  const card = session.nextCard();
  expect(card.id).toBe(cardId);
  ctx.studyService.answerCard(deckId, visitor, cardId, false);

  const progress = ctx.progressRepository.findByVisitorAndCard(visitor, cardId);
  expect(progress.level).toBe(0);
});

test('test_uc09_didnt_know_card_is_repeated_after_5_other_cards', () => {
  // Verifies: REQ-009-AC2
  const ctx = makeEnv();
  const visitor = 'visitor-student-7';
  ensureVisitor(ctx, visitor);
  const deckId = createDeckId(ctx, 'Deferred Deck', visitor);
  const ids = [];
  for (let index = 0; index < 7; index += 1) {
    ids.push(addCardId(ctx, deckId, visitor, `front-${index}`, `back-${index}`, null));
  }

  const session = beginSession(ctx, deckId, visitor);
  const first = session.nextCard();
  expect(first).toBeTruthy();
  ctx.studyService.answerCard(deckId, visitor, first.id, false);

  for (let answered = 0; answered < 5; answered += 1) {
    const other = session.nextCard();
    expect(other).toBeTruthy();
    expect(other.id).not.toBe(first.id);
    ctx.studyService.answerCard(deckId, visitor, other.id, true);
  }

  const repeated = session.nextCard();
  expect(repeated).toBeTruthy();
  expect(repeated.id).toBe(first.id);
});

test('test_uc09_didnt_know_card_is_due_tomorrow', () => {
  // Verifies: REQ-009-AC3
  const ctx = makeEnv();
  const visitor = 'visitor-student-8';
  ensureVisitor(ctx, visitor);
  const deckId = createDeckId(ctx, 'Tomorrow Deck', visitor);
  const cardId = addCardId(ctx, deckId, visitor, 'hola', 'hello', null);
  saveProgress(ctx, visitor, cardId, 3, dueAgo(2));

  const session = beginSession(ctx, deckId, visitor);
  const card = session.nextCard();
  expect(card.id).toBe(cardId);
  ctx.studyService.answerCard(deckId, visitor, cardId, false);

  const progress = ctx.progressRepository.findByVisitorAndCard(visitor, cardId);
  expect(progress.level).toBe(0);
  expectDueIn(progress, 1);
});

// ---------------------------------------------------------------------------
// REQ-010 session end condition
// ---------------------------------------------------------------------------

test('test_uc08_session_continues_until_every_card_is_knew', () => {
  // Verifies: REQ-010-AC1
  const ctx = makeEnv();
  const visitor = 'visitor-student-9';
  ensureVisitor(ctx, visitor);
  const deckId = createDeckId(ctx, 'Two Card Deck', visitor);
  addCardId(ctx, deckId, visitor, 'uno', 'one', null);
  addCardId(ctx, deckId, visitor, 'dos', 'two', null);

  const session = beginSession(ctx, deckId, visitor);
  const first = session.nextCard();
  expect(first).toBeTruthy();
  ctx.studyService.answerCard(deckId, visitor, first.id, true);

  expect(session.isFinished()).toBe(false);
  const second = session.nextCard();
  expect(second).toBeTruthy();
  expect(second.id).not.toBe(first.id);
});

test('test_uc08_session_finishes_after_last_knew_answer', () => {
  // Verifies: REQ-010-AC2
  const ctx = makeEnv();
  const visitor = 'visitor-student-10';
  ensureVisitor(ctx, visitor);
  const deckId = createDeckId(ctx, 'Finishing Deck', visitor);
  addCardId(ctx, deckId, visitor, 'uno', 'one', null);
  addCardId(ctx, deckId, visitor, 'dos', 'two', null);

  const session = beginSession(ctx, deckId, visitor);
  const first = session.nextCard();
  ctx.studyService.answerCard(deckId, visitor, first.id, true);
  const second = session.nextCard();
  ctx.studyService.answerCard(deckId, visitor, second.id, true);

  expect(session.isFinished()).toBe(true);
});

// ---------------------------------------------------------------------------
// REQ-012 progress isolation between visitors
// ---------------------------------------------------------------------------

test('test_uc09_progress_is_isolated_between_visitors', () => {
  // Verifies: REQ-012-AC1
  const ctx = makeEnv();
  const visitorA = 'visitor-iso-a';
  const visitorB = 'visitor-iso-b';
  ensureVisitor(ctx, visitorA);
  ensureVisitor(ctx, visitorB);
  const deckId = createDeckId(ctx, 'Shared Deck', visitorA);
  const cardId = addCardId(ctx, deckId, visitorA, 'hola', 'hello', null);

  const sessionA = beginSession(ctx, deckId, visitorA);
  const cardA = sessionA.nextCard();
  ctx.studyService.answerCard(deckId, visitorA, cardA.id, true);

  const progressA = ctx.progressRepository.findByVisitorAndCard(visitorA, cardId);
  const progressB = ctx.progressRepository.findByVisitorAndCard(visitorB, cardId);
  expect(progressA).toBeTruthy();
  expect(progressA.level).toBe(1);
  expect(progressB).toBeFalsy();

  const sessionB = beginSession(ctx, deckId, visitorB);
  expect(sessionB.hasDueCards()).toBe(true);
  const cardB = sessionB.nextCard();
  expect(cardB).toBeTruthy();
  expect(cardB.id).toBe(cardId);
});

test('test_uc09_each_visitor_sees_only_own_due_state', () => {
  // Verifies: REQ-012-AC2
  const ctx = makeEnv();
  const visitorA = 'visitor-own-a';
  const visitorB = 'visitor-own-b';
  ensureVisitor(ctx, visitorA);
  ensureVisitor(ctx, visitorB);
  const deckId = createDeckId(ctx, 'Own Progress Deck', visitorA);
  const cardId = addCardId(ctx, deckId, visitorA, 'hola', 'hello', null);

  const sessionA = beginSession(ctx, deckId, visitorA);
  ctx.studyService.answerCard(deckId, visitorA, sessionA.nextCard().id, true);

  const sessionB = beginSession(ctx, deckId, visitorB);
  const cardB = sessionB.nextCard();
  expect(cardB).toBeTruthy();
  expect(cardB.id).toBe(cardId);

  expect(ctx.progressRepository.findByVisitorAndCard(visitorA, cardId).level).toBe(1);
  expect(ctx.progressRepository.findByVisitorAndCard(visitorB, cardId)).toBeFalsy();
});

// ---------------------------------------------------------------------------
// REQ-013 progress when cards are edited or deleted
// ---------------------------------------------------------------------------

test('test_uc03_editing_card_text_keeps_progress', () => {
  // Verifies: REQ-013-AC1
  const ctx = makeEnv();
  const owner = 'visitor-owner-13';
  const visitor = 'visitor-student-13';
  ensureVisitor(ctx, visitor);
  const deckId = createDeckId(ctx, 'Progress Kept Deck', owner);
  const cardId = addCardId(ctx, deckId, owner, 'hola', 'hello', null);
  saveProgress(ctx, visitor, cardId, 2, dueInDays(3));
  const before = ctx.progressRepository.findByVisitorAndCard(visitor, cardId);
  const beforeDue = dueKey(before);

  ctx.cardService.updateCard(cardId, owner, 'adios', 'goodbye', 'changed');

  const after = ctx.progressRepository.findByVisitorAndCard(visitor, cardId);
  expect(after.level).toBe(2);
  expect(dueKey(after)).toBe(beforeDue);
});

test('test_uc04_deleting_card_deletes_progress_of_all_visitors', () => {
  // Verifies: REQ-013-AC2
  const ctx = makeEnv();
  const owner = 'visitor-owner-14';
  const visitorA = 'visitor-student-14a';
  const visitorB = 'visitor-student-14b';
  ensureVisitor(ctx, visitorA);
  ensureVisitor(ctx, visitorB);
  const deckId = createDeckId(ctx, 'Progress Deleted Deck', owner);
  const cardId = addCardId(ctx, deckId, owner, 'hola', 'hello', null);
  saveProgress(ctx, visitorA, cardId, 1, dueInDays(1));
  saveProgress(ctx, visitorB, cardId, 3, dueInDays(7));

  ctx.cardService.deleteCard(cardId, owner);

  expect(ctx.progressRepository.findByVisitorAndCard(visitorA, cardId)).toBeFalsy();
  expect(ctx.progressRepository.findByVisitorAndCard(visitorB, cardId)).toBeFalsy();
});

// ---------------------------------------------------------------------------
// REQ-014 technology stack (data stored in SQLite file)
// ---------------------------------------------------------------------------

test('test_uc06_data_is_written_to_sqlite_file', () => {
  // Verifies: REQ-014-AC2
  const ctx = makeEnv();
  const owner = 'visitor-owner-15';
  createDeckId(ctx, 'Persisted Deck', owner);

  expect(fs.existsSync(ctx.file)).toBe(true);
  expect(fs.statSync(ctx.file).size).toBeGreaterThan(0);

  const reopened = openDatabase(ctx.file, false);
  const decks = new DeckRepository(reopened).findAllWithDueCount(owner, today());
  expect(decks.map((deck) => deck.name)).toContain('Persisted Deck');
});

// ---------------------------------------------------------------------------
// REQ-015 capacity and response time
// ---------------------------------------------------------------------------

test('test_uc06_home_and_deck_pages_answer_within_one_second_at_capacity', async () => {
  // Verifies: REQ-015-AC1
  const ctx = makeEnv();
  const owner = 'visitor-owner-16';
  ensureVisitor(ctx, owner);
  const deckIds = [];
  for (let deckIndex = 0; deckIndex < 10; deckIndex += 1) {
    const deckId = createDeckId(ctx, `Capacity Deck ${deckIndex}`, owner);
    deckIds.push(deckId);
    for (let cardIndex = 0; cardIndex < 300; cardIndex += 1) {
      ctx.cardRepository.insert({
        id: `capacity-card-${deckIndex}-${cardIndex}`,
        deckId,
        front: `front-${deckIndex}-${cardIndex}`,
        back: `back-${deckIndex}-${cardIndex}`,
        note: null
      });
    }
  }

  const { buildApp } = await import('../src/main.js');
  const request = (await import('supertest')).default;
  const built = buildApp(ctx.file);
  const app = typeof built === 'function' ? built : built.app;
  const agent = request.agent(app);

  const startedHome = Date.now();
  const home = await agent.get('/');
  const homeDuration = Date.now() - startedHome;
  expect(home.status).toBe(200);
  expect(homeDuration).toBeLessThan(1000);

  const startedDeck = Date.now();
  const deckPage = await agent.get(`/decks/${deckIds[0]}`);
  const deckDuration = Date.now() - startedDeck;
  expect(deckPage.status).toBe(200);
  expect(deckDuration).toBeLessThan(1000);
}, 60000);

test('test_uc08_thirty_students_save_answers_in_parallel', async () => {
  // Verifies: REQ-015-AC2
  const ctx = makeEnv();
  const owner = 'visitor-owner-17';
  ensureVisitor(ctx, owner);
  const cards = [];
  for (let index = 0; index < 30; index += 1) {
    const deckId = createDeckId(ctx, `Parallel Deck ${index}`, owner);
    const cardId = addCardId(ctx, deckId, owner, `front-${index}`, `back-${index}`, null);
    cards.push({ deckId, cardId, visitor: `parallel-student-${index}` });
  }
  cards.forEach((entry) => ensureVisitor(ctx, entry.visitor));

  const started = Date.now();
  await Promise.all(
    cards.map((entry) => {
      const session = beginSession(ctx, entry.deckId, entry.visitor);
      const card = session.nextCard();
      ctx.studyService.answerCard(entry.deckId, entry.visitor, card.id, true);
    })
  );
  const duration = Date.now() - started;

  expect(duration).toBeLessThan(1000);
  cards.forEach((entry) => {
    const progress = ctx.progressRepository.findByVisitorAndCard(entry.visitor, entry.cardId);
    expect(progress).toBeTruthy();
    expect(progress.level).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// REQ-016 input length limits and required fields
// ---------------------------------------------------------------------------

test('test_uc01_deck_name_of_81_characters_is_rejected', () => {
  // Verifies: REQ-016-AC1
  const ctx = makeEnv();
  const owner = 'visitor-owner-18';
  ensureVisitor(ctx, owner);

  expect(() => ctx.deckService.createDeck('x'.repeat(81), owner)).toThrow(ValidationError);
  expect(ctx.deckService.listDecks(owner, today()).length).toBe(0);
});

test('test_uc01_deck_name_of_80_characters_is_accepted', () => {
  // Verifies: REQ-016-AC1
  const ctx = makeEnv();
  const owner = 'visitor-owner-19';

  const deckId = createDeckId(ctx, 'x'.repeat(80), owner);
  expect(ctx.deckRepository.findById(deckId)).toBeTruthy();
});

test('test_uc02_card_text_longer_than_200_characters_is_rejected', () => {
  // Verifies: REQ-016-AC2
  const ctx = makeEnv();
  const owner = 'visitor-owner-20';
  const deckId = createDeckId(ctx, 'Too Long Card Deck', owner);

  expect(() =>
    ctx.cardService.addCard(deckId, owner, 'f'.repeat(201), 'back', null)
  ).toThrow(ValidationError);
  expect(() =>
    ctx.cardService.addCard(deckId, owner, 'front', 'b'.repeat(201), null)
  ).toThrow(ValidationError);
  expect(ctx.cardRepository.findByDeck(deckId).length).toBe(0);
});

test('test_uc02_card_with_exactly_200_character_texts_is_saved', () => {
  // Verifies: REQ-016-AC3
  const ctx = makeEnv();
  const owner = 'visitor-owner-21';
  const deckId = createDeckId(ctx, 'Max Length Deck', owner);

  const front = 'f'.repeat(200);
  const back = 'b'.repeat(200);
  addCardId(ctx, deckId, owner, front, back, null);

  const cards = ctx.cardRepository.findByDeck(deckId);
  expect(cards.length).toBe(1);
  expect(cards[0].front.length).toBe(200);
  expect(cards[0].back.length).toBe(200);
});

test('test_uc02_card_note_longer_than_500_characters_is_rejected', () => {
  // Verifies: REQ-016-AC4
  const ctx = makeEnv();
  const owner = 'visitor-owner-22';
  const deckId = createDeckId(ctx, 'Long Note Deck', owner);

  expect(() =>
    ctx.cardService.addCard(deckId, owner, 'hola', 'hello', 'n'.repeat(501))
  ).toThrow(ValidationError);
  expect(ctx.cardRepository.findByDeck(deckId).length).toBe(0);
});

// ---------------------------------------------------------------------------
// REQ-017 never-studied cards are due immediately
// ---------------------------------------------------------------------------

test('test_uc07_new_cards_are_all_due_in_first_session', () => {
  // Verifies: REQ-017-AC1
  const ctx = makeEnv();
  const visitor = 'visitor-student-23';
  ensureVisitor(ctx, visitor);
  const deckId = createDeckId(ctx, 'Brand New Deck', visitor);
  const ids = [];
  for (let index = 0; index < 3; index += 1) {
    ids.push(addCardId(ctx, deckId, visitor, `front-${index}`, `back-${index}`, null));
  }

  const session = beginSession(ctx, deckId, visitor);
  expect(session.hasDueCards()).toBe(true);

  const seen = [];
  while (!session.isFinished()) {
    const card = session.nextCard();
    expect(card).toBeTruthy();
    seen.push(card.id);
    session.submitAnswer(card.id, true);
  }
  expect(seen.sort()).toEqual(ids.slice().sort());
});

// ---------------------------------------------------------------------------
// REQ-018 "study all cards anyway" does not change the schedule
// ---------------------------------------------------------------------------

test('test_uc07_study_all_anyway_does_not_change_level_or_due_date', () => {
  // Verifies: REQ-018-AC1
  const ctx = makeEnv();
  const visitor = 'visitor-student-24';
  ensureVisitor(ctx, visitor);
  const deckId = createDeckId(ctx, 'All Cards Deck', visitor);
  const cardId = addCardId(ctx, deckId, visitor, 'hola', 'hello', null);
  saveProgress(ctx, visitor, cardId, 2, dueInDays(5));
  const before = ctx.progressRepository.findByVisitorAndCard(visitor, cardId);
  const beforeLevel = before.level;
  const beforeDue = dueKey(before);

  const session = beginSession(ctx, deckId, visitor, true);
  expect(session.hasDueCards()).toBe(true);
  const card = session.nextCard();
  expect(card).toBeTruthy();
  expect(card.id).toBe(cardId);
  ctx.studyService.answerCard(deckId, visitor, card.id, true);

  const after = ctx.progressRepository.findByVisitorAndCard(visitor, cardId);
  expect(after.level).toBe(beforeLevel);
  expect(dueKey(after)).toBe(beforeDue);
});

test('test_uc07_study_all_anyway_leaves_stored_progress_unchanged_on_reopen', () => {
  // Verifies: REQ-018-AC2
  const ctx = makeEnv();
  const visitor = 'visitor-student-25';
  ensureVisitor(ctx, visitor);
  const deckId = createDeckId(ctx, 'All Cards Reopen Deck', visitor);
  const cardId = addCardId(ctx, deckId, visitor, 'hola', 'hello', null);
  saveProgress(ctx, visitor, cardId, 3, dueInDays(10));
  const before = ctx.progressRepository.findByVisitorAndCard(visitor, cardId);
  const beforeLevel = before.level;
  const beforeDue = dueKey(before);

  const session = beginSession(ctx, deckId, visitor, true);
  const card = session.nextCard();
  ctx.studyService.answerCard(deckId, visitor, card.id, false);

  const after = ctx.progressRepository.findByVisitorAndCard(visitor, cardId);
  expect(after.level).toBe(beforeLevel);
  expect(dueKey(after)).toBe(beforeDue);

  const reopened = beginSession(ctx, deckId, visitor);
  expect(reopened.hasDueCards()).toBe(false);
});

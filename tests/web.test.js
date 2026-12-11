import { test, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import request from 'supertest';

import { buildApp } from '../src/main.js';
import { Database } from '../src/database.js';
import { DeckRepository } from '../src/deck-repository.js';
import { CardRepository } from '../src/card-repository.js';
import { ProgressRepository } from '../src/progress-repository.js';
import { VisitorRepository } from '../src/visitor-repository.js';
import { InputValidator } from '../src/input-validator.js';
import { DeckService } from '../src/deck-service.js';
import { CardService } from '../src/card-service.js';
import { ReviewProgress } from '../src/review-progress.js';

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------

function makeWebEnv() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flashcard-web-'));
  const file = path.join(dir, 'app.sqlite');
  const built = buildApp(file);
  const app = typeof built === 'function' ? built : built.app;
  return { dir, file, app };
}

function openExisting(file) {
  const database = new Database(file);
  database.open(file);
  return database;
}

function setupServices(database) {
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
    deckRepository,
    cardRepository,
    progressRepository,
    visitorRepository,
    deckService,
    cardService
  };
}

function visitorCookie(response) {
  const raw = response.headers['set-cookie'];
  if (!raw) return null;
  const line = Array.isArray(raw) ? raw[0] : raw;
  const pair = line.split(';')[0];
  const separator = pair.indexOf('=');
  if (separator === -1) return null;
  return decodeURIComponent(pair.slice(separator + 1));
}

function deckIdFromHome(text) {
  const match = text.match(/\/decks\/([^"'/?&#]+)/);
  return match ? match[1] : null;
}

function cardIdFromEdit(text) {
  const match = text.match(/\/cards\/([^"'/?&#]+)/);
  return match ? match[1] : null;
}

async function createDeckThroughWeb(agent, name) {
  await agent.get('/');
  const response = await agent.post('/decks').type('form').send({ name });
  expect([200, 302, 303]).toContain(response.status);
  const home = await agent.get('/');
  const deckId = deckIdFromHome(home.text);
  expect(deckId).toBeTruthy();
  return deckId;
}

async function addCardThroughWeb(agent, deckId, front, back, note) {
  const payload = { front, back };
  if (note !== undefined) payload.note = note;
  const response = await agent
    .post(`/decks/${deckId}/cards`)
    .type('form')
    .send(payload);
  expect([200, 302, 303]).toContain(response.status);
  const editPage = await agent.get(`/decks/${deckId}/edit`);
  const cardId = cardIdFromEdit(editPage.text);
  expect(cardId).toBeTruthy();
  return cardId;
}

async function startStudy(agent, deckId) {
  const response = await agent.post(`/decks/${deckId}/study`);
  expect([200, 302, 303]).toContain(response.status);
  return agent.get(`/decks/${deckId}/study`);
}

// Ids that no deck or card has, in the shape the application itself uses
// (decks get a UUID, cards a plain integer).
function unknownDeckId() {
  return randomUUID();
}

function unknownCardId() {
  return String(900000000 + Math.floor(Math.random() * 50000000));
}

function expectNotFound(response, label) {
  expect(response.status, `${label}: ${response.text}`).toBe(404);
  expect([301, 302, 303, 307, 308]).not.toContain(response.status);
  expect(response.headers.location).toBeUndefined();
}

function setupDueDeck(file, visitorId, name, level, dueDate) {
  const database = openExisting(file);
  const services = setupServices(database);
  if (!services.visitorRepository.findById(visitorId)) {
    services.visitorRepository.insert(visitorId);
  }
  const deck = services.deckService.createDeck(name, visitorId);
  const deckId = deck && typeof deck === 'object' && deck.id !== undefined ? deck.id : deck;
  services.cardService.addCard(deckId, visitorId, 'hola', 'hello', null);
  const card = services.cardRepository.findByDeck(deckId)[0];
  services.progressRepository.save(new ReviewProgress(visitorId, card.id, level, dueDate));
  return { deckId, cardId: card.id };
}

// ---------------------------------------------------------------------------
// SC-01 create a deck and see it first on the home page
// ---------------------------------------------------------------------------

test('test_uc01_create_deck_and_see_it_first_on_home', async () => {
  // Verifies: SC-01, REQ-001-AC1, REQ-001-AC2
  const { app } = makeWebEnv();
  const agent = request.agent(app);
  await agent.get('/');

  await agent.post('/decks').type('form').send({ name: 'Alpha Deck' });
  await agent.post('/decks').type('form').send({ name: 'Beta Deck' });

  const home = await agent.get('/');
  expect(home.status).toBe(200);
  expect(home.text).toContain('Alpha Deck');
  expect(home.text).toContain('Beta Deck');
  expect(home.text.indexOf('Beta Deck')).toBeLessThan(home.text.indexOf('Alpha Deck'));
});

// ---------------------------------------------------------------------------
// SC-02 deck owner adds a card
// ---------------------------------------------------------------------------

test('test_uc02_deck_owner_adds_card', async () => {
  // Verifies: SC-02, REQ-002-AC1
  const { app } = makeWebEnv();
  const agent = request.agent(app);
  const deckId = await createDeckThroughWeb(agent, 'Card Adding Deck');

  await addCardThroughWeb(agent, deckId, 'hola', 'hello', 'A greeting');

  const editPage = await agent.get(`/decks/${deckId}/edit`);
  expect(editPage.text).toContain('hola');
  expect(editPage.text).toContain('hello');
  expect(editPage.text).toContain('A greeting');
});

// ---------------------------------------------------------------------------
// SC-03 deck owner edits a card's text
// ---------------------------------------------------------------------------

test('test_uc03_deck_owner_edits_card_text', async () => {
  // Verifies: SC-03, REQ-003-AC1
  const { app } = makeWebEnv();
  const agent = request.agent(app);
  const deckId = await createDeckThroughWeb(agent, 'Editing Deck');
  const cardId = await addCardThroughWeb(agent, deckId, 'hola', 'hello', null);

  const response = await agent
    .post(`/cards/${cardId}/edit`)
    .type('form')
    .send({ front: 'adios', back: 'goodbye', note: '' });
  expect([200, 302, 303]).toContain(response.status);

  const editPage = await agent.get(`/decks/${deckId}/edit`);
  expect(editPage.text).toContain('adios');
  expect(editPage.text).toContain('goodbye');
});

// ---------------------------------------------------------------------------
// SC-04 deck owner deletes a card
// ---------------------------------------------------------------------------

test('test_uc04_deck_owner_deletes_card', async () => {
  // Verifies: SC-04, REQ-003
  const { app } = makeWebEnv();
  const agent = request.agent(app);
  const deckId = await createDeckThroughWeb(agent, 'Deleting Card Deck');
  await addCardThroughWeb(agent, deckId, 'borrame', 'delete me', null);
  const editPage = await agent.get(`/decks/${deckId}/edit`);
  const cardId = cardIdFromEdit(editPage.text);

  const response = await agent.post(`/cards/${cardId}/delete`);
  expect([200, 302, 303]).toContain(response.status);

  const after = await agent.get(`/decks/${deckId}/edit`);
  expect(after.text).not.toContain('borrame');
});

// ---------------------------------------------------------------------------
// SC-05 deck owner deletes a deck
// ---------------------------------------------------------------------------

test('test_uc05_deck_owner_deletes_deck', async () => {
  // Verifies: SC-05, REQ-004-AC1
  const { app } = makeWebEnv();
  const agent = request.agent(app);
  const deckId = await createDeckThroughWeb(agent, 'Doomed Deck');

  const response = await agent.post(`/decks/${deckId}/delete`);
  expect([200, 302, 303]).toContain(response.status);

  const home = await agent.get('/');
  expect(home.text).not.toContain('Doomed Deck');
});

// ---------------------------------------------------------------------------
// SC-06 visitor opens the home page and a deck page
// ---------------------------------------------------------------------------

test('test_uc06_home_lists_deck_and_clicking_opens_deck_page', async () => {
  // Verifies: SC-06, REQ-005-AC1, REQ-005-AC2, REQ-014-AC1
  const { app } = makeWebEnv();
  const agent = request.agent(app);
  const deckId = await createDeckThroughWeb(agent, 'Clickable Deck');

  const home = await agent.get('/');
  expect(home.status).toBe(200);
  expect(home.headers['content-type']).toMatch(/text\/html/);
  expect(home.text).toContain('Clickable Deck');
  expect(home.text).toContain(`/decks/${deckId}`);

  const deckPage = await agent.get(`/decks/${deckId}`);
  expect(deckPage.status).toBe(200);
  expect(deckPage.text).toContain('Clickable Deck');
});

// ---------------------------------------------------------------------------
// SC-07 student starts a session with the due cards
// ---------------------------------------------------------------------------

test('test_uc07_student_starts_session_with_due_cards', async () => {
  // Verifies: SC-07, REQ-006-AC1, REQ-017-AC1
  const { app } = makeWebEnv();
  const agent = request.agent(app);
  const deckId = await createDeckThroughWeb(agent, 'Study Due Deck');
  await addCardThroughWeb(agent, deckId, 'estudiar', 'to study', null);

  const studyPage = await startStudy(agent, deckId);
  expect(studyPage.status).toBe(200);
  expect(studyPage.text).toContain('estudiar');
});

// ---------------------------------------------------------------------------
// SC-08 flip a card and answer "knew it"
// ---------------------------------------------------------------------------

test('test_uc08_student_flips_card_and_answers_knew_it', async () => {
  // Verifies: SC-08, REQ-007-AC1, REQ-007-AC2, REQ-002-AC3
  const { app } = makeWebEnv();
  const agent = request.agent(app);
  const deckId = await createDeckThroughWeb(agent, 'Flip Deck');
  const cardId = await addCardThroughWeb(
    agent,
    deckId,
    'gato',
    'cat',
    'a small furry animal'
  );

  const studyPage = await startStudy(agent, deckId);
  expect(studyPage.text).toContain('gato');
  expect(studyPage.text).not.toContain('a small furry animal');

  const flipPage = await agent.get(`/decks/${deckId}/study/flip`);
  expect(flipPage.status).toBe(200);
  expect(flipPage.text).toContain('gato');
  expect(flipPage.text).toContain('cat');
  expect(flipPage.text).toContain('a small furry animal');
  expect(flipPage.text).toMatch(/knew it/i);
  expect(flipPage.text).toMatch(/know it/i);

  const answer = await agent
    .post(`/decks/${deckId}/study/answer`)
    .type('form')
    .send({ cardId, knewIt: 'true', answer: 'knew' });
  expect(answer.status).toBeLessThan(400);
});

// ---------------------------------------------------------------------------
// SC-09 no card is due: study all cards anyway without changing the schedule
// ---------------------------------------------------------------------------

test('test_uc07_no_due_card_offers_study_all_anyway', async () => {
  // Verifies: SC-09, REQ-006-AC2, REQ-018-AC1
  const { app, file } = makeWebEnv();
  const agent = request.agent(app);
  const home = await agent.get('/');
  const visitorId = visitorCookie(home);
  expect(visitorId).toBeTruthy();

  const { deckId } = setupDueDeck(
    file,
    visitorId,
    'Nothing Due Web Deck',
    2,
    new Date(Date.now() + 24 * 60 * 60 * 1000)
  );

  await agent.post(`/decks/${deckId}/study`);
  const studyPage = await agent.get(`/decks/${deckId}/study`);
  expect(studyPage.text).toMatch(/no card is due today/i);
  expect(studyPage.text).toMatch(/anyway/i);

  const allResponse = await agent.post(`/decks/${deckId}/study-all`);
  expect([200, 302, 303]).toContain(allResponse.status);

  const allPage = await agent.get(`/decks/${deckId}/study`);
  expect(allPage.text).toContain('hola');
});

// ---------------------------------------------------------------------------
// REQ-011 visitor identification by cookie
// ---------------------------------------------------------------------------

test('test_uc09_first_visit_sets_visitor_cookie_and_record', async () => {
  // Verifies: REQ-011-AC1
  const { app, file } = makeWebEnv();
  const agent = request.agent(app);
  const home = await agent.get('/');
  const visitorId = visitorCookie(home);
  expect(visitorId).toBeTruthy();
  expect(visitorId.length).toBeGreaterThan(0);

  const database = openExisting(file);
  const visitor = new VisitorRepository(database).findById(visitorId);
  expect(visitor).toBeTruthy();
});

test('test_uc09_returning_visitor_uses_stored_progress', async () => {
  // Verifies: REQ-011-AC2
  const { app, file } = makeWebEnv();
  const agent = request.agent(app);
  const home = await agent.get('/');
  const visitorId = visitorCookie(home);
  expect(visitorId).toBeTruthy();

  const { deckId } = setupDueDeck(
    file,
    visitorId,
    'Returning Visitor Deck',
    2,
    new Date(Date.now() + 24 * 60 * 60 * 1000)
  );

  await agent.post(`/decks/${deckId}/study`);
  const studyPage = await agent.get(`/decks/${deckId}/study`);
  expect(studyPage.text).toMatch(/no card is due today/i);
});

// ---------------------------------------------------------------------------
// REQ-003 / REQ-004 ownership refusals through the web client
// ---------------------------------------------------------------------------

test('test_uc03_non_owner_edit_page_is_refused', async () => {
  // Verifies: REQ-003-AC2
  const { app } = makeWebEnv();
  const owner = request.agent(app);
  const deckId = await createDeckThroughWeb(owner, 'Owner Only Deck');
  const cardId = await addCardThroughWeb(owner, deckId, 'secreto', 'secret', null);

  const intruder = request.agent(app);
  await intruder.get('/');
  const refused = await intruder.get(`/decks/${deckId}/edit`);
  expect(refused.status).not.toBe(200);

  const attempted = await intruder
    .post(`/cards/${cardId}/edit`)
    .type('form')
    .send({ front: 'hacked', back: 'hacked', note: '' });
  expect(attempted.status).not.toBe(200);

  const ownerView = await owner.get(`/decks/${deckId}/edit`);
  expect(ownerView.text).toContain('secreto');
  expect(ownerView.text).not.toContain('hacked');
});

test('test_uc05_non_owner_cannot_delete_deck', async () => {
  // Verifies: REQ-004-AC2
  const { app } = makeWebEnv();
  const owner = request.agent(app);
  const deckId = await createDeckThroughWeb(owner, 'Safe Deck');

  const intruder = request.agent(app);
  await intruder.get('/');
  await intruder.post(`/decks/${deckId}/delete`);

  const home = await owner.get('/');
  expect(home.text).toContain('Safe Deck');
});

// ---------------------------------------------------------------------------
// Deleting an unknown deck answers 404 and deletes nothing (API-04)
// ---------------------------------------------------------------------------

test('test_uc05_delete_unknown_deck_answers_404', async () => {
  // Verifies: REQ-004-AC2, API-04
  const { app } = makeWebEnv();
  const agent = request.agent(app);
  await agent.get('/');
  const deckId = await createDeckThroughWeb(agent, 'Untouched Deck');

  const missingDeck = String(900000000 + Math.floor(Math.random() * 50000000));
  const response = await agent.post(`/decks/${missingDeck}/delete`);

  expect(response.status).toBe(404);
  expect([301, 302, 303, 307, 308]).not.toContain(response.status);
  expect(response.headers.location).toBeUndefined();

  // The unknown-deck request must not have removed or touched the existing deck.
  const home = await agent.get('/');
  expect(home.status).toBe(200);
  expect(home.text).toContain('Untouched Deck');
  expect(home.text).toContain(`/decks/${deckId}`);
});

// ---------------------------------------------------------------------------
// The study page without a running session answers 404 (API-09/API-10)
// ---------------------------------------------------------------------------

test('test_uc07_study_page_without_running_session_answers_404', async () => {
  // Verifies: API-09, API-10
  const { app } = makeWebEnv();
  const agent = request.agent(app);
  const deckId = await createDeckThroughWeb(agent, 'No Session Deck');
  await addCardThroughWeb(agent, deckId, 'hola', 'hello', null);

  // No study session was started for this visitor and deck.
  const response = await agent.get(`/decks/${deckId}/study`);

  expect(response.status).toBe(404);
  expect([301, 302, 303, 307, 308]).not.toContain(response.status);
  expect(response.headers.location).toBeUndefined();
});

// ---------------------------------------------------------------------------
// Unknown resources answer 404, while an existing resource of another visitor
// still answers 403: a missing resource must not be confused with a refusal.
// ---------------------------------------------------------------------------

test('test_system_uc02_unknown_deck_edit_page_answers_404', async () => {
  // Verifies: API-05, REQ-003-AC2
  const { app } = makeWebEnv();
  const owner = request.agent(app);
  const deckId = await createDeckThroughWeb(owner, 'Owner Edit Page Deck');
  const cardId = await addCardThroughWeb(owner, deckId, 'original', 'original back', null);

  const intruder = request.agent(app);
  await intruder.get('/');

  const missing = await intruder.get(`/decks/${unknownDeckId()}/edit`);
  expectNotFound(missing, 'GET /decks/{unknown}/edit');

  // An existing deck of another visitor is refused, not reported as missing.
  const foreign = await intruder.get(`/decks/${deckId}/edit`);
  expect(foreign.status).toBe(403);

  // Neither request changed the deck or its cards.
  const ownerView = await owner.get(`/decks/${deckId}/edit`);
  expect(ownerView.status).toBe(200);
  expect(ownerView.text).toContain('original');
  expect(ownerView.text).toContain(`/cards/${cardId}`);

  const home = await owner.get('/');
  expect(home.status).toBe(200);
  expect(home.text).toContain('Owner Edit Page Deck');
  expect(home.text).toContain(`/decks/${deckId}`);
});

test('test_system_uc02_unknown_deck_add_card_answers_404', async () => {
  // Verifies: API-06, REQ-003-AC2
  const { app, file } = makeWebEnv();
  const owner = request.agent(app);
  const deckId = await createDeckThroughWeb(owner, 'Owner Add Card Deck');

  const intruder = request.agent(app);
  await intruder.get('/');

  const missing = await intruder
    .post(`/decks/${unknownDeckId()}/cards`)
    .type('form')
    .send({ front: 'fantasma', back: 'ghost' });
  expectNotFound(missing, 'POST /decks/{unknown}/cards');

  // An existing deck of another visitor is refused, not reported as missing.
  const foreign = await intruder
    .post(`/decks/${deckId}/cards`)
    .type('form')
    .send({ front: 'intruso', back: 'intruder' });
  expect(foreign.status).toBe(403);

  // No card was created, neither for the unknown deck nor for the foreign one.
  const database = openExisting(file);
  const cards = new CardRepository(database).findByDeck(deckId);
  expect(cards.length).toBe(0);

  const ownerView = await owner.get(`/decks/${deckId}/edit`);
  expect(ownerView.status).toBe(200);
  expect(ownerView.text).not.toContain('fantasma');
  expect(ownerView.text).not.toContain('intruso');
});

test('test_system_uc03_unknown_card_edit_answers_404', async () => {
  // Verifies: API-07, REQ-003-AC2
  const { app, file } = makeWebEnv();
  const owner = request.agent(app);
  const deckId = await createDeckThroughWeb(owner, 'Owner Edit Card Deck');
  const cardId = await addCardThroughWeb(owner, deckId, 'original', 'original back', null);

  const intruder = request.agent(app);
  await intruder.get('/');

  const missing = await intruder
    .post(`/cards/${unknownCardId()}/edit`)
    .type('form')
    .send({ front: 'fantasma', back: 'ghost', note: '' });
  expectNotFound(missing, 'POST /cards/{unknown}/edit');

  // An existing card of another visitor is refused, not reported as missing.
  const foreign = await intruder
    .post(`/cards/${cardId}/edit`)
    .type('form')
    .send({ front: 'hacked', back: 'hacked', note: '' });
  expect(foreign.status).toBe(403);

  // The card texts are unchanged.
  const database = openExisting(file);
  const card = new CardRepository(database).findById(cardId);
  expect(card).toBeTruthy();
  expect(card.front).toBe('original');
  expect(card.back).toBe('original back');

  const ownerView = await owner.get(`/decks/${deckId}/edit`);
  expect(ownerView.text).toContain('original');
  expect(ownerView.text).not.toContain('hacked');
  expect(ownerView.text).not.toContain('fantasma');
});

test('test_system_uc04_unknown_card_delete_answers_404', async () => {
  // Verifies: API-08, REQ-003-AC2
  const { app, file } = makeWebEnv();
  const owner = request.agent(app);
  const deckId = await createDeckThroughWeb(owner, 'Owner Delete Card Deck');
  const cardId = await addCardThroughWeb(owner, deckId, 'borrame', 'delete me', null);

  const intruder = request.agent(app);
  await intruder.get('/');

  const missing = await intruder.post(`/cards/${unknownCardId()}/delete`);
  expectNotFound(missing, 'POST /cards/{unknown}/delete');

  // An existing card of another visitor is refused, not reported as missing.
  const foreign = await intruder.post(`/cards/${cardId}/delete`);
  expect(foreign.status).toBe(403);

  // The card still exists with its texts.
  const database = openExisting(file);
  const card = new CardRepository(database).findById(cardId);
  expect(card).toBeTruthy();
  expect(card.front).toBe('borrame');

  const ownerView = await owner.get(`/decks/${deckId}/edit`);
  expect(ownerView.status).toBe(200);
  expect(ownerView.text).toContain('borrame');
});

test('test_system_uc08_flip_without_running_session_answers_404', async () => {
  // Verifies: API-12, REQ-003-AC2
  const { app } = makeWebEnv();
  const owner = request.agent(app);
  const deckId = await createDeckThroughWeb(owner, 'Flip No Session Deck');
  await addCardThroughWeb(owner, deckId, 'gato', 'cat', null);

  // No study session was started for this visitor and deck.
  const response = await owner.get(`/decks/${deckId}/study/flip`);
  expectNotFound(response, 'GET /decks/{known}/study/flip without a session');

  // The deck is not missing: another visitor is still refused on it (403).
  const intruder = request.agent(app);
  await intruder.get('/');
  const foreign = await intruder.get(`/decks/${deckId}/edit`);
  expect(foreign.status).toBe(403);

  // Nothing changed on the deck page.
  const deckPage = await owner.get(`/decks/${deckId}`);
  expect(deckPage.status).toBe(200);
  expect(deckPage.text).toContain('Flip No Session Deck');
});

test('test_system_uc08_answer_without_running_session_answers_404', async () => {
  // Verifies: API-13, REQ-003-AC2
  const { app, file } = makeWebEnv();
  const owner = request.agent(app);
  const firstVisit = await owner.get('/');
  const visitorId = visitorCookie(firstVisit);
  expect(visitorId).toBeTruthy();
  const deckId = await createDeckThroughWeb(owner, 'Answer No Session Deck');
  const cardId = await addCardThroughWeb(owner, deckId, 'perro', 'dog', null);

  // No study session was started for this visitor and deck.
  const response = await owner
    .post(`/decks/${deckId}/study/answer`)
    .type('form')
    .send({ cardId, knewIt: 'true' });
  expectNotFound(response, 'POST /decks/{known}/study/answer without a session');

  // The deck is not missing: another visitor is still refused on it (403).
  const intruder = request.agent(app);
  await intruder.get('/');
  const foreign = await intruder.get(`/decks/${deckId}/edit`);
  expect(foreign.status).toBe(403);

  // No progress was recorded by the refused answer.
  const database = openExisting(file);
  const progress = new ProgressRepository(database).findByVisitorAndCard(
    visitorId,
    cardId
  );
  expect(progress == null).toBe(true);
});

test('test_system_uc08_flip_on_unknown_deck_answers_404', async () => {
  // Verifies: API-12, REQ-003-AC2
  const { app } = makeWebEnv();
  const owner = request.agent(app);
  const deckId = await createDeckThroughWeb(owner, 'Known Flip Deck');
  await addCardThroughWeb(owner, deckId, 'sol', 'sun', null);

  const response = await owner.get(`/decks/${unknownDeckId()}/study/flip`);
  expectNotFound(response, 'GET /decks/{unknown}/study/flip');

  // The existing deck of another visitor is still refused, not reported missing.
  const intruder = request.agent(app);
  await intruder.get('/');
  const foreign = await intruder.get(`/decks/${deckId}/edit`);
  expect(foreign.status).toBe(403);

  const home = await owner.get('/');
  expect(home.text).toContain('Known Flip Deck');
});

test('test_system_uc08_answer_on_unknown_deck_answers_404', async () => {
  // Verifies: API-13, REQ-003-AC2
  const { app } = makeWebEnv();
  const owner = request.agent(app);
  const deckId = await createDeckThroughWeb(owner, 'Known Answer Deck');
  const cardId = await addCardThroughWeb(owner, deckId, 'luna', 'moon', null);

  const response = await owner
    .post(`/decks/${unknownDeckId()}/study/answer`)
    .type('form')
    .send({ cardId, knewIt: 'true' });
  expectNotFound(response, 'POST /decks/{unknown}/study/answer');

  // The existing deck of another visitor is still refused, not reported missing.
  const intruder = request.agent(app);
  await intruder.get('/');
  const foreign = await intruder.get(`/decks/${deckId}/edit`);
  expect(foreign.status).toBe(403);

  const home = await owner.get('/');
  expect(home.text).toContain('Known Answer Deck');
});

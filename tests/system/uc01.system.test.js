import { it, expect } from 'vitest';
import {
  Visitor,
  createDeck,
  uid,
  sleep,
  parseForms,
  listEntryFor,
  cardCountIn,
  snippet,
} from './helpers.js';

// ---------------------------------------------------------------------------
// UC-01: create a deck
// ---------------------------------------------------------------------------

it('test_system_uc01_create_deck_is_stored_and_listed_first', async () => {
  // Verifies: UC-01, SC-01, REQ-001-AC1, REQ-001-AC2, REQ-005-AC1, API-01, API-02
  const visitor = new Visitor('creator');

  const home = await visitor.get('/');
  expect(home.status).toBe(200);
  expect(home.headers.get('content-type')).toMatch(/text\/html/);
  expect(
    parseForms(home.text).some((f) => f.action === '/decks' && f.method === 'post'),
    `new-deck form on the home page: ${snippet(home.text)}`,
  ).toBe(true);

  const olderName = `Deck ${uid()}`;
  const olderId = await createDeck(visitor, olderName);

  // A clear time gap so "newest first" cannot hinge on a timestamp tie.
  await sleep(1100);

  const newerName = `Deck ${uid()}`;
  const newerId = await createDeck(visitor, newerName);
  expect(newerId).not.toBe(olderId);

  const after = await visitor.get('/');
  expect(after.status).toBe(200);
  expect(after.text).toContain(olderName);
  expect(after.text).toContain(newerName);
  expect(
    after.text.indexOf(newerName),
    'the deck created last is listed before the deck created before it',
  ).toBeLessThan(after.text.indexOf(olderName));

  const olderEntry = listEntryFor(after.text, olderName);
  const newerEntry = listEntryFor(after.text, newerName);
  expect(olderEntry, `deck list entry for the older deck: ${snippet(after.text)}`).not.toBeNull();
  expect(newerEntry, `deck list entry for the newer deck: ${snippet(after.text)}`).not.toBeNull();
  expect(cardCountIn(olderEntry)).toBe(0);
  expect(cardCountIn(newerEntry)).toBe(0);

  // Both decks really exist and can be opened.
  for (const [id, name] of [
    [olderId, olderName],
    [newerId, newerName],
  ]) {
    const deckPage = await visitor.get(`/decks/${id}`);
    expect(deckPage.status).toBe(200);
    expect(deckPage.text).toContain(name);
  }
});

it('test_system_uc01_rejects_invalid_deck_names', async () => {
  // Verifies: UC-01, REQ-016-AC1, API-02 (error 400: empty or too long name)
  const visitor = new Visitor('creator');

  const empty = await visitor.post('/decks', { name: '' });
  expect(empty.status, `empty deck name body: ${snippet(empty.text)}`).toBe(400);

  const tooLongName = 'D'.repeat(71) + uid(); // 81 characters
  expect(tooLongName.length).toBe(81);
  const tooLong = await visitor.post('/decks', { name: tooLongName });
  expect(tooLong.status, `long deck name body: ${snippet(tooLong.text)}`).toBe(400);

  const home = await visitor.get('/');
  expect(home.text).not.toContain(tooLongName);
});

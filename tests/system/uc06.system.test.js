import { it, expect } from 'vitest';
import {
  Visitor,
  createDeck,
  addCardOk,
  deckHrefFor,
  listEntryFor,
  cardCountIn,
  uid,
  sleep,
  snippet,
} from './helpers.js';

// ---------------------------------------------------------------------------
// UC-06: browse the deck list and open a deck
// ---------------------------------------------------------------------------

it('test_system_uc06_home_lists_decks_newest_first_and_opens', async () => {
  // Verifies: UC-06, SC-06, REQ-005-AC1, REQ-005-AC2, REQ-014-AC1, API-01, API-03
  const visitor = new Visitor('visitor');

  const firstName = `Deck ${uid()}`;
  const firstId = await createDeck(visitor, firstName);

  await sleep(1100); // keep "newest first" clear of a timestamp tie

  const secondName = `Deck ${uid()}`;
  const secondId = await createDeck(visitor, secondName);
  await addCardOk(visitor, secondId, { front: `front${uid()}`, back: `back${uid()}` });

  const home = await visitor.get('/');
  expect(home.status).toBe(200);
  expect(home.headers.get('content-type')).toMatch(/text\/html/);

  const firstEntry = listEntryFor(home.text, firstName);
  const secondEntry = listEntryFor(home.text, secondName);
  expect(firstEntry, `list entry for ${firstName}: ${snippet(home.text)}`).not.toBeNull();
  expect(secondEntry, `list entry for ${secondName}: ${snippet(home.text)}`).not.toBeNull();
  expect(cardCountIn(firstEntry)).toBe(0);
  expect(cardCountIn(secondEntry)).toBe(1);
  expect(home.text.indexOf(secondName)).toBeLessThan(home.text.indexOf(firstName));

  const href = deckHrefFor(home.text, firstName);
  expect(href, `link to ${firstName} on the home page: ${snippet(home.text, 1200)}`).toBeTruthy();
  const opened = await visitor.get(href);
  expect(opened.status).toBe(200);
  expect(opened.text).toContain(firstName);

  const deckPage = await visitor.get(`/decks/${firstId}`);
  expect(deckPage.status).toBe(200);
  expect(deckPage.text).toContain(firstName);
  expect(deckPage.text).toMatch(/study/i);
});

it('test_system_uc06_missing_resources_return_404', async () => {
  // Verifies: API-03, API-04, API-05, API-06, API-07, API-08, API-09, API-10,
  //           API-11, API-12, API-13 (error 404 for an unknown deck or card)
  const visitor = new Visitor('visitor');
  const missingDeck = String(900000000 + Math.floor(Math.random() * 50000000));
  const missingCard = String(900000000 + Math.floor(Math.random() * 50000000));

  const cases = [
    ['GET', `/decks/${missingDeck}`, null],
    ['POST', `/decks/${missingDeck}/delete`, {}],
    ['GET', `/decks/${missingDeck}/edit`, null],
    ['POST', `/decks/${missingDeck}/cards`, { front: 'f', back: 'b' }],
    ['POST', `/decks/${missingDeck}/study`, {}],
    ['POST', `/decks/${missingDeck}/study-all`, {}],
    ['GET', `/decks/${missingDeck}/study`, null],
    ['GET', `/decks/${missingDeck}/study/flip`, null],
    ['POST', `/decks/${missingDeck}/study/answer`, { cardId: '1', knewIt: 'true' }],
    ['POST', `/cards/${missingCard}/edit`, { front: 'f', back: 'b' }],
    ['POST', `/cards/${missingCard}/delete`, {}],
  ];

  const notFoundFailures = [];
  for (const [method, path, fields] of cases) {
    const res = method === 'GET' ? await visitor.get(path) : await visitor.post(path, fields);
    if (res.status !== 404) {
      notFoundFailures.push(`${method} ${path} -> ${res.status} (${snippet(res.text, 120)})`);
    }
  }
  expect(
    notFoundFailures.join(' | '),
    'endpoints answering 404 for an unknown deck/card',
  ).toBe('');
});

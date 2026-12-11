import { it, expect } from 'vitest';
import { randomUUID } from 'node:crypto';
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

// Ids that no deck or card has, in the shape the application itself uses
// (decks get a UUID, cards a plain integer): every endpoint is asked about a
// resource that does not exist and must answer with the documented 404.
const missingDeckId = () => randomUUID();
const missingCardId = () => String(900000000 + Math.floor(Math.random() * 50000000));

const missingResourceCases = [
  ['API-03', 'GET', (deck) => `/decks/${deck}`, null],
  ['API-04', 'POST', (deck) => `/decks/${deck}/delete`, {}],
  ['API-05', 'GET', (deck) => `/decks/${deck}/edit`, null],
  ['API-06', 'POST', (deck) => `/decks/${deck}/cards`, { front: 'f', back: 'b' }],
  ['API-07', 'POST', (deck, card) => `/cards/${card}/edit`, { front: 'f', back: 'b' }],
  ['API-08', 'POST', (deck, card) => `/cards/${card}/delete`, {}],
  ['API-09', 'POST', (deck) => `/decks/${deck}/study`, {}],
  ['API-10', 'POST', (deck) => `/decks/${deck}/study-all`, {}],
  ['API-11', 'GET', (deck) => `/decks/${deck}/study`, null],
  ['API-12', 'GET', (deck) => `/decks/${deck}/study/flip`, null],
  ['API-13', 'POST', (deck) => `/decks/${deck}/study/answer`, { cardId: '1', knewIt: 'true' }],
];

for (const [apiId, method, pathOf, fields] of missingResourceCases) {
  it(`test_system_uc06_missing_deck_or_card_answers_404_${apiId.replace('-', '')}`, async () => {
    // Verifies: UC-06 and the documented error of the endpoint named in this test's
    // name (its endpoint id, one of API-03..API-13): 404 for an unknown deck or card.
    const visitor = new Visitor('visitor');
    const path = pathOf(missingDeckId(), missingCardId());
    const res = method === 'GET' ? await visitor.get(path) : await visitor.post(path, fields);
    expect(res.status, `${method} ${path}: ${snippet(res.text, 120)}`).toBe(404);
  });
}

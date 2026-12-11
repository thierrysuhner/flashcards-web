import { it, expect } from 'vitest';
import { randomUUID } from 'node:crypto';
import {
  Visitor,
  createDeck,
  addCardOk,
  deckHrefFor,
  listEntryFor,
  cardCountIn,
  startStudy,
  answerCurrent,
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

it('test_system_uc06_home_lists_decks_with_due_counts_for_visitor', async () => {
  // Verifies: UC-06, SC-06, REQ-005-AC1, REQ-005-AC3, REQ-005-AC4, REQ-012-AC2
  const owner = new Visitor('owner');

  const deckName = `Due Count Deck ${uid()}`;
  const deckId = await createDeck(owner, deckName);
  await addCardOk(owner, deckId, { front: `uno${uid()}`, back: `one${uid()}` });
  await addCardOk(owner, deckId, { front: `dos${uid()}`, back: `two${uid()}` });
  await addCardOk(owner, deckId, { front: `tres${uid()}`, back: `three${uid()}` });

  // The owner studies one of the three cards; two remain due for the owner.
  await startStudy(owner, deckId);
  await answerCurrent(owner, deckId, true);

  // A second visitor with a different cookie never studied the deck, so all
  // three cards are due for them and the owner's answer must not change that.
  const other = new Visitor('other');
  await other.get('/');

  const ownerHome = await owner.get('/');
  const otherHome = await other.get('/');
  expect(ownerHome.status).toBe(200);
  expect(otherHome.status).toBe(200);

  const ownerEntry = listEntryFor(ownerHome.text, deckName);
  const otherEntry = listEntryFor(otherHome.text, deckName);
  expect(ownerEntry, `owner list entry: ${snippet(ownerHome.text, 1200)}`).not.toBeNull();
  expect(otherEntry, `other list entry: ${snippet(otherHome.text, 1200)}`).not.toBeNull();

  expect(cardCountIn(ownerEntry)).toBe(3);
  expect(cardCountIn(otherEntry)).toBe(3);
  expect(ownerEntry).toMatch(/2\s*due/i);
  expect(otherEntry).toMatch(/3\s*due/i);
  expect(ownerEntry).not.toBe(otherEntry);

  // A deck with nothing due for the requesting visitor shows "nothing due".
  const nothingName = `Nothing Due Deck ${uid()}`;
  const nothingId = await createDeck(owner, nothingName);
  await addCardOk(owner, nothingId, { front: `solo${uid()}`, back: `only${uid()}` });
  await startStudy(owner, nothingId);
  await answerCurrent(owner, nothingId, true);

  const afterHome = await owner.get('/');
  const nothingEntry = listEntryFor(afterHome.text, nothingName);
  expect(nothingEntry, `nothing-due entry: ${snippet(afterHome.text, 1200)}`).not.toBeNull();
  expect(nothingEntry).toMatch(/nothing due/i);
});

// Ids that no deck or card has, in the shape the application itself uses
// (decks get a UUID, cards a plain integer): every endpoint is asked about a
// resource that does not exist and must answer with the documented 404.
const missingDeckId = () => randomUUID();
const missingCardId = () => String(900000000 + Math.floor(Math.random() * 50000000));

// Every case has its own explicit name, so each missing-resource endpoint shows
// up as a separate test instead of one generated name.
const missingResourceCases = [
  {
    api: 'API-03',
    name: 'test_system_uc06_unknown_deck_page_answers_404',
    method: 'GET',
    pathOf: (deck) => `/decks/${deck}`,
  },
  {
    api: 'API-04',
    name: 'test_system_uc06_unknown_deck_delete_answers_404',
    method: 'POST',
    pathOf: (deck) => `/decks/${deck}/delete`,
    fields: {},
  },
  {
    api: 'API-05',
    name: 'test_system_uc06_unknown_deck_edit_page_answers_404',
    method: 'GET',
    pathOf: (deck) => `/decks/${deck}/edit`,
  },
  {
    api: 'API-06',
    name: 'test_system_uc06_unknown_deck_add_card_answers_404',
    method: 'POST',
    pathOf: (deck) => `/decks/${deck}/cards`,
    fields: { front: 'f', back: 'b' },
  },
  {
    api: 'API-07',
    name: 'test_system_uc06_unknown_card_edit_answers_404',
    method: 'POST',
    pathOf: (deck, card) => `/cards/${card}/edit`,
    fields: { front: 'f', back: 'b' },
  },
  {
    api: 'API-08',
    name: 'test_system_uc06_unknown_card_delete_answers_404',
    method: 'POST',
    pathOf: (deck, card) => `/cards/${card}/delete`,
    fields: {},
  },
  {
    api: 'API-09',
    name: 'test_system_uc06_unknown_deck_start_study_answers_404',
    method: 'POST',
    pathOf: (deck) => `/decks/${deck}/study`,
    fields: {},
  },
  {
    api: 'API-10',
    name: 'test_system_uc06_unknown_deck_study_all_answers_404',
    method: 'POST',
    pathOf: (deck) => `/decks/${deck}/study-all`,
    fields: {},
  },
  {
    api: 'API-11',
    name: 'test_system_uc06_unknown_deck_study_page_answers_404',
    method: 'GET',
    pathOf: (deck) => `/decks/${deck}/study`,
  },
  {
    api: 'API-12',
    name: 'test_system_uc06_unknown_deck_flip_answers_404',
    method: 'GET',
    pathOf: (deck) => `/decks/${deck}/study/flip`,
  },
  {
    api: 'API-13',
    name: 'test_system_uc06_unknown_deck_answer_answers_404',
    method: 'POST',
    pathOf: (deck) => `/decks/${deck}/study/answer`,
    fields: { cardId: '1', knewIt: 'true' },
  },
];

for (const { api, name, method, pathOf, fields } of missingResourceCases) {
  it(name, async () => {
    // Verifies: UC-06 and the documented error of the endpoint named in this test's
    // name (its endpoint id, one of API-03..API-13): 404 for an unknown deck or card.
    const visitor = new Visitor('visitor');
    const path = pathOf(missingDeckId(), missingCardId());
    const res = method === 'GET' ? await visitor.get(path) : await visitor.post(path, fields);
    expect(res.status, `${api} ${method} ${path}: ${snippet(res.text, 120)}`).toBe(404);
  });
}

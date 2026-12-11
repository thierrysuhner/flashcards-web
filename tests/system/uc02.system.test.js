import { it, expect } from 'vitest';
import {
  Visitor,
  createDeck,
  addCard,
  addCardOk,
  cardsFromEditPage,
  cardCountIn,
  parseForms,
  uid,
  snippet,
  isRedirect,
} from './helpers.js';

// ---------------------------------------------------------------------------
// UC-02: add a card to a deck
// ---------------------------------------------------------------------------

it('test_system_uc02_owner_adds_card_without_note', async () => {
  // Verifies: UC-02, SC-02, REQ-002-AC1, API-05, API-06
  const owner = new Visitor('owner');
  const deckId = await createDeck(owner, `Deck ${uid()}`);

  const editPage = await owner.get(`/decks/${deckId}/edit`);
  expect(editPage.status, `edit page body: ${snippet(editPage.text)}`).toBe(200);
  expect(
    parseForms(editPage.text).some((f) => f.action === `/decks/${deckId}/cards`),
    `add-card form on the edit page: ${snippet(editPage.text)}`,
  ).toBe(true);

  const front = `front${uid()}`;
  const back = `back${uid()}`;
  const saved = await addCard(owner, deckId, { front, back });
  expect(isRedirect(saved.status), `add card body: ${snippet(saved.text)}`).toBe(true);

  const cards = cardsFromEditPage((await owner.get(`/decks/${deckId}/edit`)).text);
  expect(cards.length).toBe(1);
  expect(cards[0].front).toBe(front);
  expect(cards[0].back).toBe(back);

  const deckPage = await owner.get(`/decks/${deckId}`);
  expect(cardCountIn(deckPage.text), `deck page card count: ${snippet(deckPage.text)}`).toBe(1);
});

it('test_system_uc02_rejects_empty_and_overlong_card_input', async () => {
  // Verifies: UC-02, REQ-002-AC2, REQ-016-AC2, REQ-016-AC4,
  //           API-06 (error 400: empty or too long text)
  const owner = new Visitor('owner');
  const deckId = await createDeck(owner, `Deck ${uid()}`);

  const cases = [
    { front: '', back: `back${uid()}` },
    { front: `front${uid()}`, back: '' },
    { front: 'F'.repeat(201), back: `back${uid()}` },
    { front: `front${uid()}`, back: 'B'.repeat(201) },
    { front: `front${uid()}`, back: `back${uid()}`, note: 'N'.repeat(501) },
  ];

  for (const fields of cases) {
    const res = await addCard(owner, deckId, fields);
    expect(
      res.status,
      `invalid card ${JSON.stringify(fields).slice(0, 90)} -> ${snippet(res.text)}`,
    ).toBe(400);
  }

  const cards = cardsFromEditPage((await owner.get(`/decks/${deckId}/edit`)).text);
  expect(cards.length).toBe(0);
});

it('test_system_uc02_accepts_two_hundred_character_texts', async () => {
  // Verifies: UC-02, REQ-016-AC3, API-06
  const owner = new Visitor('owner');
  const deckId = await createDeck(owner, `Deck ${uid()}`);

  const suffix = uid();
  const front = 'F'.repeat(200 - suffix.length) + suffix;
  const back = 'B'.repeat(200 - suffix.length) + suffix;
  expect(front.length).toBe(200);
  expect(back.length).toBe(200);

  await addCardOk(owner, deckId, { front, back });

  const cards = cardsFromEditPage((await owner.get(`/decks/${deckId}/edit`)).text);
  expect(cards.length).toBe(1);
  expect(cards[0].front).toBe(front);
  expect(cards[0].back).toBe(back);
});

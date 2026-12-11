import { it, expect } from 'vitest';
import {
  Visitor,
  createDeck,
  addCardOk,
  cardsFromEditPage,
  cardCountIn,
  uid,
  snippet,
  isRedirect,
} from './helpers.js';

// ---------------------------------------------------------------------------
// UC-04: delete a card
// ---------------------------------------------------------------------------

it('test_system_uc04_owner_deletes_card', async () => {
  // Verifies: UC-04, SC-04, REQ-013-AC2, API-08
  const owner = new Visitor('owner');
  const deckId = await createDeck(owner, `Deck ${uid()}`);
  await addCardOk(owner, deckId, { front: `front${uid()}`, back: `back${uid()}` });

  const cards = cardsFromEditPage((await owner.get(`/decks/${deckId}/edit`)).text);
  expect(cards.length).toBe(1);
  const cardId = cards[0].id;

  const deleted = await owner.post(`/cards/${cardId}/delete`, {});
  expect(isRedirect(deleted.status), `delete card body: ${snippet(deleted.text)}`).toBe(true);

  const after = cardsFromEditPage((await owner.get(`/decks/${deckId}/edit`)).text);
  expect(after.length).toBe(0);
  expect(cardCountIn((await owner.get(`/decks/${deckId}`)).text)).toBe(0);
});

it('test_system_uc04_non_owner_cannot_delete_card', async () => {
  // Verifies: UC-04, REQ-003, API-08 (error 403)
  const owner = new Visitor('owner');
  const stranger = new Visitor('stranger');
  const deckId = await createDeck(owner, `Deck ${uid()}`);
  const front = `front${uid()}`;
  await addCardOk(owner, deckId, { front, back: `back${uid()}` });

  const cardId = cardsFromEditPage((await owner.get(`/decks/${deckId}/edit`)).text)[0].id;
  const res = await stranger.post(`/cards/${cardId}/delete`, {});
  expect(res.status, `delete by a stranger: ${snippet(res.text)}`).toBe(403);

  const cards = cardsFromEditPage((await owner.get(`/decks/${deckId}/edit`)).text);
  expect(cards.length).toBe(1);
  expect(cards[0].front).toBe(front);
});

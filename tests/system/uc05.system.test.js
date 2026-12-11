import { it, expect } from 'vitest';
import {
  Visitor,
  createDeck,
  addCardOk,
  listEntryFor,
  uid,
  snippet,
  isRedirect,
} from './helpers.js';

// ---------------------------------------------------------------------------
// UC-05: delete a deck
// ---------------------------------------------------------------------------

it('test_system_uc05_owner_deletes_deck', async () => {
  // Verifies: UC-05, SC-05, REQ-004-AC1, API-04
  const owner = new Visitor('owner');
  const name = `Deck ${uid()}`;
  const deckId = await createDeck(owner, name);
  await addCardOk(owner, deckId, { front: `front${uid()}`, back: `back${uid()}` });

  const deleted = await owner.post(`/decks/${deckId}/delete`, {});
  expect(isRedirect(deleted.status), `delete deck body: ${snippet(deleted.text)}`).toBe(true);

  const home = await owner.get('/');
  expect(home.status).toBe(200);
  expect(home.text).not.toContain(name);
  expect(listEntryFor(home.text, name)).toBeNull();

  const deckPage = await owner.get(`/decks/${deckId}`);
  expect(deckPage.status, `deleted deck page: ${snippet(deckPage.text)}`).toBe(404);
});

it('test_system_uc05_non_owner_cannot_delete_deck', async () => {
  // Verifies: UC-05, REQ-004-AC2, API-04 (error 403)
  const owner = new Visitor('owner');
  const stranger = new Visitor('stranger');
  const name = `Deck ${uid()}`;
  const deckId = await createDeck(owner, name);

  const res = await stranger.post(`/decks/${deckId}/delete`, {});
  expect(res.status, `delete by a stranger: ${snippet(res.text)}`).toBe(403);

  // The refused deletion must not have removed anything.
  const deckPage = await owner.get(`/decks/${deckId}`);
  expect(deckPage.status, `deck page after a refused deletion: ${snippet(deckPage.text)}`).toBe(200);
  expect(deckPage.text).toContain(name);
  expect((await owner.get('/')).text).toContain(name);
});

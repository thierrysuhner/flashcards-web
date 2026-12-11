import { it, expect } from 'vitest';
import {
  Visitor,
  createDeck,
  addCard,
  addCardOk,
  editCard,
  cardsFromEditPage,
  startStudy,
  flipCurrent,
  answerCurrent,
  uid,
  snippet,
  isRedirect,
  FINISHED_RE,
} from './helpers.js';

// ---------------------------------------------------------------------------
// UC-03: edit a card
// ---------------------------------------------------------------------------

it('test_system_uc03_owner_edit_changes_text_shown_on_next_study', async () => {
  // Verifies: UC-03, SC-03, REQ-003-AC1, API-07
  const owner = new Visitor('owner');
  const deckId = await createDeck(owner, `Deck ${uid()}`);

  const oldFront = `oldfront${uid()}`;
  const oldBack = `oldback${uid()}`;
  const oldNote = `oldnote${uid()}`;
  await addCardOk(owner, deckId, { front: oldFront, back: oldBack, note: oldNote });

  const cards = cardsFromEditPage((await owner.get(`/decks/${deckId}/edit`)).text);
  expect(cards.length).toBe(1);
  const cardId = cards[0].id;

  const newFront = `newfront${uid()}`;
  const newBack = `newback${uid()}`;
  const newNote = `newnote${uid()}`;
  const edited = await editCard(owner, cardId, {
    front: newFront,
    back: newBack,
    note: newNote,
  });
  expect(isRedirect(edited.status), `edit card body: ${snippet(edited.text)}`).toBe(true);

  const editPage = await owner.get(`/decks/${deckId}/edit`);
  expect(editPage.text).toContain(newFront);
  expect(editPage.text).toContain(newBack);
  expect(editPage.text).not.toContain(oldFront);
  expect(editPage.text).not.toContain(oldBack);

  const studyPage = await startStudy(owner, deckId);
  expect(studyPage.text).toContain(newFront);
  expect(studyPage.text).not.toContain(oldFront);
  expect(studyPage.text).not.toContain(oldBack);

  const flipped = await flipCurrent(owner, deckId);
  expect(flipped.text).toContain(newBack);
  expect(flipped.text).toContain(newNote);
  expect(flipped.text).not.toContain(oldBack);
  expect(flipped.text).not.toContain(oldNote);
});

it('test_system_uc03_edit_keeps_review_progress', async () => {
  // Verifies: UC-03, REQ-013-AC1, REQ-008-AC1 (progress survives a text change), API-07
  const owner = new Visitor('owner');
  const deckId = await createDeck(owner, `Deck ${uid()}`);

  const front = `front${uid()}`;
  const back = `back${uid()}`;
  await addCardOk(owner, deckId, { front, back });

  await startStudy(owner, deckId);
  const finished = await answerCurrent(owner, deckId, true);
  expect(finished.text).toMatch(FINISHED_RE);

  const cards = cardsFromEditPage((await owner.get(`/decks/${deckId}/edit`)).text);
  expect(cards.length).toBe(1);
  const editedFront = `editedfront${uid()}`;
  const edited = await editCard(owner, cards[0].id, {
    front: editedFront,
    back: `editedback${uid()}`,
  });
  expect(isRedirect(edited.status), `edit card body: ${snippet(edited.text)}`).toBe(true);

  // The card kept its review progress (level 1, due tomorrow), so it is not due today.
  const again = await startStudy(owner, deckId);
  expect(
    again.text,
    `card reviewed before the text edit must not be due again today: ${snippet(again.text, 800)}`,
  ).toMatch(/no card is due/i);
});

it('test_system_uc03_non_owner_cannot_edit_card', async () => {
  // Verifies: UC-03, REQ-003-AC2, API-05 (error 403), API-06 (error 403), API-07 (error 403)
  const owner = new Visitor('owner');
  const stranger = new Visitor('stranger');
  const deckId = await createDeck(owner, `Deck ${uid()}`);

  const front = `front${uid()}`;
  const back = `back${uid()}`;
  await addCardOk(owner, deckId, { front, back });
  const cardId = cardsFromEditPage((await owner.get(`/decks/${deckId}/edit`)).text)[0].id;

  const editPage = await stranger.get(`/decks/${deckId}/edit`);
  expect(editPage.status, `edit page body for a stranger: ${snippet(editPage.text)}`).toBe(403);

  const added = await addCard(stranger, deckId, {
    front: `hack${uid()}`,
    back: `hack${uid()}`,
  });
  expect(added.status, `add card by a stranger: ${snippet(added.text)}`).toBe(403);

  const edited = await editCard(stranger, cardId, {
    front: `hacked${uid()}`,
    back: `hacked${uid()}`,
  });
  expect(edited.status, `edit card by a stranger: ${snippet(edited.text)}`).toBe(403);

  const cards = cardsFromEditPage((await owner.get(`/decks/${deckId}/edit`)).text);
  expect(cards.length).toBe(1);
  expect(cards[0].front).toBe(front);
  expect(cards[0].back).toBe(back);
});

it('test_system_uc03_rejects_invalid_card_edit', async () => {
  // Verifies: UC-03, REQ-016-AC2, REQ-016-AC4, API-07 (error 400)
  const owner = new Visitor('owner');
  const deckId = await createDeck(owner, `Deck ${uid()}`);

  const front = `front${uid()}`;
  const back = `back${uid()}`;
  await addCardOk(owner, deckId, { front, back });
  const cardId = cardsFromEditPage((await owner.get(`/decks/${deckId}/edit`)).text)[0].id;

  const emptyFront = await editCard(owner, cardId, { front: '', back });
  expect(emptyFront.status, `body: ${snippet(emptyFront.text)}`).toBe(400);

  const emptyBack = await editCard(owner, cardId, { front, back: '' });
  expect(emptyBack.status, `body: ${snippet(emptyBack.text)}`).toBe(400);

  const tooLong = await editCard(owner, cardId, { front, back: 'B'.repeat(201) });
  expect(tooLong.status, `body: ${snippet(tooLong.text)}`).toBe(400);

  const tooLongNote = await editCard(owner, cardId, { front, back, note: 'N'.repeat(501) });
  expect(tooLongNote.status, `body: ${snippet(tooLongNote.text)}`).toBe(400);

  const cards = cardsFromEditPage((await owner.get(`/decks/${deckId}/edit`)).text);
  expect(cards[0].front).toBe(front);
  expect(cards[0].back).toBe(back);
});

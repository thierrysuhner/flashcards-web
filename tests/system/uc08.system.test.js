import { it, expect } from 'vitest';
import {
  Visitor,
  createDeck,
  addCardOk,
  cardsFromEditPage,
  startStudy,
  flipCurrent,
  answerCurrent,
  frontIn,
  uid,
  snippet,
  NOT_KNEW_RE,
  FINISHED_RE,
} from './helpers.js';

// ---------------------------------------------------------------------------
// UC-08: flip a card, answer it and finish the session
// ---------------------------------------------------------------------------

it('test_system_uc08_flip_reveals_translation_note_and_buttons', async () => {
  // Verifies: UC-08, SC-08, REQ-007-AC1, REQ-007-AC2, REQ-002-AC3, API-11, API-12
  const student = new Visitor('student');
  const deckId = await createDeck(student, `Deck ${uid()}`);

  const front = `front${uid()}`;
  const back = `back${uid()}`;
  const note = `note${uid()}`;
  await addCardOk(student, deckId, { front, back, note });

  const page = await startStudy(student, deckId);
  expect(page.text).toContain(front);
  expect(page.text).not.toContain(back);
  expect(page.text).not.toContain(note);

  const flipped = await flipCurrent(student, deckId);
  expect(flipped.text).toContain(back);
  expect(flipped.text).toContain(note);
  expect(flipped.text).toMatch(/knew/i);
  expect(flipped.text).toMatch(NOT_KNEW_RE);
});

it('test_system_uc08_flip_without_note_shows_translation_and_buttons', async () => {
  // Verifies: UC-08, REQ-007-AC2 (note is optional), REQ-002-AC1, API-12
  const student = new Visitor('student');
  const deckId = await createDeck(student, `Deck ${uid()}`);

  const front = `front${uid()}`;
  const back = `back${uid()}`;
  await addCardOk(student, deckId, { front, back });

  await startStudy(student, deckId);
  const flipped = await flipCurrent(student, deckId);
  expect(flipped.text).toContain(back);
  expect(flipped.text).toMatch(/knew/i);
  expect(flipped.text).toMatch(NOT_KNEW_RE);
});

it('test_system_uc08_session_ends_only_when_every_card_is_known', async () => {
  // Verifies: UC-08, REQ-010-AC1, REQ-010-AC2, REQ-008-AC1, API-13
  const student = new Visitor('student');
  const deckId = await createDeck(student, `Deck ${uid()}`);

  const fronts = [`frontA${uid()}`, `frontB${uid()}`];
  await addCardOk(student, deckId, { front: fronts[0], back: `backA${uid()}` });
  await addCardOk(student, deckId, { front: fronts[1], back: `backB${uid()}` });

  const page = await startStudy(student, deckId);
  const first = frontIn(page.text, fronts);
  expect(first).not.toBeNull();
  const second = fronts[0] === first ? fronts[1] : fronts[0];

  const afterFirst = await answerCurrent(student, deckId, true);
  expect(afterFirst.text, 'the session continues while a card is still unanswered').not.toMatch(
    FINISHED_RE,
  );
  expect(afterFirst.text).toContain(second);

  const afterSecond = await answerCurrent(student, deckId, true);
  expect(afterSecond.text).toMatch(FINISHED_RE);
});

it('test_system_uc08_didnt_know_card_returns_after_five_cards', async () => {
  // Verifies: UC-08, REQ-009-AC1, REQ-009-AC2, REQ-009-AC3, SC-08, API-13
  const student = new Visitor('student');
  const deckId = await createDeck(student, `Deck ${uid()}`);

  const fronts = [];
  for (let i = 0; i < 6; i += 1) {
    const front = `front${i}${uid()}`;
    fronts.push(front);
    await addCardOk(student, deckId, { front, back: `back${i}${uid()}` });
  }

  const page = await startStudy(student, deckId);
  const deferredFront = frontIn(page.text, fronts);
  expect(deferredFront, `first card: ${snippet(page.text, 600)}`).not.toBeNull();

  let current = (await answerCurrent(student, deckId, false)).text;
  const answered = new Set([deferredFront]);

  for (let i = 0; i < 5; i += 1) {
    const candidates = fronts.filter((f) => !answered.has(f));
    const front = frontIn(current, candidates);
    expect(front, `a fresh card after answer ${i}: ${snippet(current, 600)}`).not.toBeNull();
    answered.add(front);
    expect(current, 'the card answered "didn\'t know it" is not shown right away').not.toContain(
      deferredFront,
    );
    current = (await answerCurrent(student, deckId, true)).text;
  }

  // After five other cards the deferred card is presented again.
  expect(current, `deferred card not presented again: ${snippet(current, 600)}`).toContain(
    deferredFront,
  );
  expect(current).not.toMatch(FINISHED_RE);

  const done = await answerCurrent(student, deckId, true);
  expect(done.text).toMatch(FINISHED_RE);
});

// A deck of two cards that this visitor has never studied: no session exists yet.
async function deckWithoutSession() {
  const student = new Visitor('student');
  const deckId = await createDeck(student, `Deck ${uid()}`);
  const fronts = [`frontA${uid()}`, `frontB${uid()}`];
  await addCardOk(student, deckId, { front: fronts[0], back: `backA${uid()}` });
  await addCardOk(student, deckId, { front: fronts[1], back: `backB${uid()}` });
  return { student, deckId, fronts };
}

it('test_system_uc08_study_page_without_running_session_answers_404', async () => {
  // Verifies: UC-08, API-11 (error 404: no running session for this deck)
  const { student, deckId } = await deckWithoutSession();
  const res = await student.get(`/decks/${deckId}/study`);
  expect(res.status, `GET /decks/${deckId}/study: ${snippet(res.text, 160)}`).toBe(404);
});

it('test_system_uc08_flip_without_running_session_answers_404', async () => {
  // Verifies: UC-08, REQ-007, API-12 (error 404: no running session for this deck)
  const { student, deckId } = await deckWithoutSession();
  const res = await student.get(`/decks/${deckId}/study/flip`);
  expect(res.status, `GET /decks/${deckId}/study/flip: ${snippet(res.text, 160)}`).toBe(404);
});

it('test_system_uc08_answer_without_running_session_answers_404', async () => {
  // Verifies: UC-08, API-13 (error 404: no running session for this deck)
  const { student, deckId } = await deckWithoutSession();
  const res = await student.post(`/decks/${deckId}/study/answer`, {
    cardId: '1',
    knewIt: 'true',
  });
  expect(res.status, `POST /decks/${deckId}/study/answer: ${snippet(res.text, 160)}`).toBe(404);
});

it('test_system_uc08_answer_rejects_card_that_is_not_current', async () => {
  // Verifies: UC-08, API-13 (error 400: the card is not the current card of the session)
  const { student, deckId, fronts } = await deckWithoutSession();

  const page = await startStudy(student, deckId);
  const currentFront = frontIn(page.text, fronts);
  expect(currentFront, `first card of the session: ${snippet(page.text, 400)}`).not.toBeNull();

  const cards = cardsFromEditPage((await student.get(`/decks/${deckId}/edit`)).text);
  const currentCard = cards.find((c) => c.front === currentFront);
  const otherCard = cards.find((c) => c.front !== currentFront);
  expect(currentCard, 'the current card exists in the deck').toBeTruthy();
  expect(otherCard, 'another card of the deck exists').toBeTruthy();

  // Answering a card that is not the session's current card is rejected.
  const wrong = await student.post(`/decks/${deckId}/study/answer`, {
    cardId: otherCard.id,
    knewIt: 'true',
  });
  expect(wrong.status, `answering a non-current card: ${snippet(wrong.text)}`).toBe(400);
});

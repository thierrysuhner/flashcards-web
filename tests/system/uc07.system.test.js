import { it, expect } from 'vitest';
import {
  Visitor,
  createDeck,
  addCardOk,
  startStudy,
  answerCurrent,
  frontIn,
  parseForms,
  uid,
  snippet,
  FINISHED_RE,
} from './helpers.js';

// ---------------------------------------------------------------------------
// UC-07: study the cards due now
// ---------------------------------------------------------------------------

it('test_system_uc07_study_presents_only_due_cards', async () => {
  // Verifies: UC-07, SC-07, REQ-006-AC1, REQ-017-AC1, REQ-017-AC2, REQ-010-AC1,
  //           API-09, API-11
  const student = new Visitor('student');
  const deckId = await createDeck(student, `Deck ${uid()}`);

  const frontA = `frontA${uid()}`;
  const backA = `backA${uid()}`;
  const frontB = `frontB${uid()}`;
  const backB = `backB${uid()}`;
  await addCardOk(student, deckId, { front: frontA, back: backA });
  await addCardOk(student, deckId, { front: frontB, back: backB });

  // Never studied cards are due immediately: the session shows one of them.
  const page = await startStudy(student, deckId);
  const first = frontIn(page.text, [frontA, frontB]);
  expect(first, `a never studied card is due: ${snippet(page.text, 800)}`).not.toBeNull();
  expect(page.text).not.toContain(backA);
  expect(page.text).not.toContain(backB);
  const other = first === frontA ? frontB : frontA;
  expect(page.text, 'only the current card is shown, not the whole session').not.toContain(other);

  const next = await answerCurrent(student, deckId, true);
  expect(next.text).toContain(other);
  expect(next.text).not.toMatch(FINISHED_RE);

  const done = await answerCurrent(student, deckId, true);
  expect(done.text).toMatch(FINISHED_RE);

  // Both cards were answered 'knew it' today: nothing is due any more.
  const after = await startStudy(student, deckId);
  expect(after.text).toMatch(/no card is due/i);
});

it('test_system_uc07_no_due_card_message_and_study_all_keeps_schedule', async () => {
  // Verifies: UC-07, SC-09, REQ-006-AC2, REQ-018-AC1, REQ-018-AC2, API-09, API-10
  const student = new Visitor('student');
  const deckId = await createDeck(student, `Deck ${uid()}`);

  const front = `front${uid()}`;
  const back = `back${uid()}`;
  const note = `note${uid()}`;
  await addCardOk(student, deckId, { front, back, note });

  const firstSession = await startStudy(student, deckId);
  expect(firstSession.text).toContain(front);
  const finished = await answerCurrent(student, deckId, true);
  expect(finished.text).toMatch(FINISHED_RE);

  // The card was reviewed today, so nothing is due now.
  const noDue = await startStudy(student, deckId);
  expect(noDue.text, `no-due page: ${snippet(noDue.text, 800)}`).toMatch(/no card is due/i);
  expect(noDue.text).toMatch(/study all cards anyway/i);
  expect(
    parseForms(noDue.text).some((f) => /study-all/.test(f.action)) || /study-all/.test(noDue.text),
    'option to study all cards anyway',
  ).toBe(true);

  // Practice mode presents the card but must not change the schedule.
  const practice = await startStudy(student, deckId, { all: true });
  expect(practice.text).toContain(front);
  expect(practice.text).not.toContain(back);
  const practiced = await answerCurrent(student, deckId, true);
  expect(practiced.text).toMatch(FINISHED_RE);

  const stillNoDue = await startStudy(student, deckId);
  expect(
    stillNoDue.text,
    `the practice session must not have changed the review schedule: ${snippet(stillNoDue.text, 800)}`,
  ).toMatch(/no card is due/i);
});

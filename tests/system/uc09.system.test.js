import { it, expect } from 'vitest';
import {
  Visitor,
  createDeck,
  addCardOk,
  startStudy,
  answerCurrent,
  uid,
  snippet,
  FINISHED_RE,
} from './helpers.js';

// ---------------------------------------------------------------------------
// UC-09: identify the visitor by cookie, keep the progress apart
// ---------------------------------------------------------------------------

it('test_system_uc09_visitor_cookie_and_progress_isolation', async () => {
  // Verifies: UC-09, REQ-011-AC1, REQ-011-AC2, REQ-012-AC1, REQ-012-AC2
  const owner = new Visitor('owner');
  const other = new Visitor('other');

  const firstHome = await owner.get('/');
  expect(firstHome.status).toBe(200);
  const setCookies =
    typeof firstHome.headers.getSetCookie === 'function'
      ? firstHome.headers.getSetCookie()
      : [firstHome.headers.get('set-cookie')].filter(Boolean);
  expect(setCookies.length, 'a visitor id cookie is set on the first visit').toBeGreaterThan(0);

  await other.get('/');
  expect(owner.jar.size, 'the visitor keeps the cookie').toBeGreaterThan(0);
  expect(other.jar.size, 'the visitor keeps the cookie').toBeGreaterThan(0);
  expect([...owner.jar.values()][0], 'two visitors get different ids').not.toBe(
    [...other.jar.values()][0],
  );

  const deckId = await createDeck(owner, `Deck ${uid()}`);
  const front = `front${uid()}`;
  await addCardOk(owner, deckId, { front, back: `back${uid()}` });

  await startStudy(owner, deckId);
  const finished = await answerCurrent(owner, deckId, true);
  expect(finished.text).toMatch(FINISHED_RE);

  // The same browser (same cookie) finds its progress again.
  const ownerAgain = await startStudy(owner, deckId);
  expect(
    ownerAgain.text,
    `the returning visitor's progress is used: ${snippet(ownerAgain.text, 800)}`,
  ).toMatch(/no card is due/i);

  // A different visitor still has the card due: the progress is not shared.
  const otherSession = await startStudy(other, deckId);
  expect(otherSession.text).toContain(front);
  expect(otherSession.text).not.toMatch(/no card is due/i);
});

it('test_system_uc09_progress_of_one_visitor_does_not_leak_to_another', async () => {
  // Verifies: UC-09, REQ-012-AC1, REQ-012-AC2, API-13
  const first = new Visitor('first');
  const second = new Visitor('second');

  await first.get('/');
  await second.get('/');

  const deckId = await createDeck(first, `Deck ${uid()}`);
  const front = `front${uid()}`;
  await addCardOk(first, deckId, { front, back: `back${uid()}` });

  // First visitor studies the card and answers it.
  await startStudy(first, deckId);
  await answerCurrent(first, deckId, true);

  // Second visitor starts their own session: the card is still due for them.
  const secondSession = await startStudy(second, deckId);
  expect(secondSession.text).toContain(front);
  const secondDone = await answerCurrent(second, deckId, true);
  expect(secondDone.text).toMatch(FINISHED_RE);

  // Both visitors now find their own finished state, independently.
  expect((await startStudy(first, deckId)).text).toMatch(/no card is due/i);
  expect((await startStudy(second, deckId)).text).toMatch(/no card is due/i);
});

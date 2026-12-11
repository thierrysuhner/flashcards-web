import { test, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import request from 'supertest';

import { buildApp } from '../src/main.js';

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------

function makeWebEnv() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flashcard-show-deck-'));
  const file = path.join(dir, 'app.sqlite');
  const built = buildApp(file);
  const app = typeof built === 'function' ? built : built.app;
  return { dir, file, app };
}

function decodeEntities(value) {
  return String(value)
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');
}

function anchorText(html) {
  return decodeEntities(String(html).replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

// Finds the link on a rendered page that opens the deck with the given name.
function deckHrefFor(html, name) {
  const anchorRe = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  let match;
  while ((match = anchorRe.exec(String(html))) !== null) {
    const attrs = match[1];
    const hrefMatch = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(attrs);
    const href = hrefMatch ? (hrefMatch[1] ?? hrefMatch[2]) : '';
    if (!/\/decks\/[A-Za-z0-9_-]+\/?$/.test(href.split('#')[0].split('?')[0])) {
      continue;
    }
    if (anchorText(match[2]).includes(name)) return href;
  }
  return null;
}

async function createDeckThroughWeb(agent, name) {
  await agent.get('/');
  const response = await agent.post('/decks').type('form').send({ name });
  expect([200, 302, 303]).toContain(response.status);

  const home = await agent.get('/');
  expect(home.status).toBe(200);
  const href = deckHrefFor(home.text, name);
  expect(href, `link opening deck "${name}" on the home page: ${home.text}`).toBeTruthy();
  const match = /\/decks\/([^"'/?&#]+)/.exec(href);
  expect(match, `deck id in "${href}"`).toBeTruthy();
  return match[1];
}

// ---------------------------------------------------------------------------
// REQ-005-AC2: clicking a deck on the home page opens that deck's page
// ---------------------------------------------------------------------------

test('test_uc06_click_deck_opens_that_deck_page_and_unknown_deck_is_404', async () => {
  // Verifies: REQ-005-AC2
  const { app } = makeWebEnv();
  const agent = request.agent(app);

  const firstName = `Opened Deck Alpha ${randomUUID().slice(0, 8)}`;
  const secondName = `Opened Deck Beta ${randomUUID().slice(0, 8)}`;
  const firstId = await createDeckThroughWeb(agent, firstName);
  const secondId = await createDeckThroughWeb(agent, secondName);
  expect(firstId).not.toBe(secondId);

  // From the home page list, each deck's own link opens that deck's page.
  const home = await agent.get('/');
  expect(home.status).toBe(200);
  expect(home.headers['content-type']).toMatch(/text\/html/);

  const href = deckHrefFor(home.text, firstName);
  expect(href, `link for "${firstName}" on the home page: ${home.text}`).toBeTruthy();
  expect(href).toBe(`/decks/${firstId}`);

  const opened = await agent.get(href);
  expect(opened.status).toBe(200);
  expect(opened.headers['content-type']).toMatch(/text\/html/);
  expect(opened.text).toContain(firstName);
  expect(opened.text).not.toContain(secondName);

  const secondPage = await agent.get(`/decks/${secondId}`);
  expect(secondPage.status).toBe(200);
  expect(secondPage.text).toContain(secondName);

  // A deck that does not exist must answer exactly 404 (not 405 or anything
  // else), so a changed status constant in showDeck is caught here.
  const missing = await agent.get(`/decks/${randomUUID()}`);
  expect(missing.status).toBe(404);
  expect([301, 302, 303, 307, 308]).not.toContain(missing.status);
  expect(missing.headers.location).toBeUndefined();

  // The existing decks are still reachable after the missing one.
  const stillThere = await agent.get(`/decks/${firstId}`);
  expect(stillThere.status).toBe(200);
  expect(stillThere.text).toContain(firstName);
});

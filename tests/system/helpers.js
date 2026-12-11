// Shared helpers for the system tests.
//
// These tests are black box: they talk to the deployed application over HTTP the
// way a browser does. Nothing here imports the application code and nothing here
// opens its database; ids and values are always read out of the answers.

import { expect } from 'vitest';

const BASE = process.env.SYSTEM_BASE_URL;
if (!BASE) {
  throw new Error('SYSTEM_BASE_URL is not set');
}

export { BASE };

export const REDIRECTS = [301, 302, 303, 307, 308];
export const isRedirect = (status) => REDIRECTS.includes(status);

// "finished", "complete", "well done", ... as a study session's completion message.
export const FINISHED_RE =
  /(finished|finish|complete|completed|well done|great job|nice work|you did it|all done|session (?:is )?(?:over|complete)|congratulat)/i;

// "didn't know it" with straight or curly apostrophes.
export const NOT_KNEW_RE = /didn[’']?t|not\s+know|don[’']?t\s+know/i;

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export const uid = () =>
  Math.random().toString(36).slice(2).padEnd(10, '0').slice(0, 10);

export function snippet(text, max = 600) {
  const clean = String(text ?? '');
  return clean.length > max ? `${clean.slice(0, max)}…` : clean;
}

export function decodeEntities(text) {
  return String(text)
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');
}

export function stripTags(html) {
  return decodeEntities(String(html).replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseAttrs(source) {
  const attrs = {};
  const re = /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;
  let m;
  while ((m = re.exec(source)) !== null) {
    const name = m[1].toLowerCase();
    attrs[name] = m[2] ?? m[3] ?? m[4] ?? '';
  }
  return attrs;
}

// Reads the forms of a server-rendered page the way a browser would.
export function parseForms(html) {
  const forms = [];
  const formRe = /<form\b([^>]*)>([\s\S]*?)<\/form>/gi;
  let m;
  while ((m = formRe.exec(html)) !== null) {
    const attrs = parseAttrs(m[1]);
    const body = m[2];
    const form = {
      action: attrs.action || '',
      method: (attrs.method || 'get').toLowerCase(),
      inputs: [],
      buttons: [],
    };

    const inputRe = /<input\b([^>]*?)\/?>/gi;
    let i;
    while ((i = inputRe.exec(body)) !== null) {
      const a = parseAttrs(i[1]);
      const type = (a.type || 'text').toLowerCase();
      if (type === 'submit' || type === 'button' || type === 'image') {
        form.buttons.push({ name: a.name || '', value: a.value || '', text: a.value || '' });
      } else {
        form.inputs.push({ name: a.name || '', value: a.value ?? '', type });
      }
    }

    const textareaRe = /<textarea\b([^>]*)>([\s\S]*?)<\/textarea>/gi;
    let t;
    while ((t = textareaRe.exec(body)) !== null) {
      const a = parseAttrs(t[1]);
      form.inputs.push({ name: a.name || '', value: decodeEntities(t[2]), type: 'textarea' });
    }

    const buttonRe = /<button\b([^>]*)>([\s\S]*?)<\/button>/gi;
    let b;
    while ((b = buttonRe.exec(body)) !== null) {
      const a = parseAttrs(b[1]);
      const text = stripTags(b[2]);
      form.buttons.push({ name: a.name || '', value: a.value ?? '', text: text || a.value || '' });
    }

    forms.push(form);
  }
  return forms;
}

// A browser-like session: it keeps the cookies the server sets and sends them
// back on every further request, and it does not follow redirects by itself.
export class Visitor {
  constructor(label) {
    this.label = label;
    this.jar = new Map();
  }

  cookieHeader() {
    return [...this.jar.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
  }

  storeCookies(headers) {
    let list = [];
    if (typeof headers.getSetCookie === 'function') {
      list = headers.getSetCookie();
    } else {
      const raw = headers.get('set-cookie');
      if (raw) list = [raw];
    }
    for (const cookie of list || []) {
      const pair = cookie.split(';')[0];
      const eq = pair.indexOf('=');
      if (eq > 0) this.jar.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim());
    }
  }

  async request(path, options = {}) {
    const target = path instanceof URL ? path : new URL(path, BASE);
    const headers = new Headers(options.headers || {});
    if (this.jar.size > 0) headers.set('cookie', this.cookieHeader());
    const res = await fetch(target, { ...options, headers, redirect: 'manual' });
    this.storeCookies(res.headers);
    const text = await res.text();
    return {
      status: res.status,
      headers: res.headers,
      location: res.headers.get('location'),
      text,
    };
  }

  get(path) {
    return this.request(path, { method: 'GET' });
  }

  post(path, fields = {}) {
    const body = new URLSearchParams();
    for (const [key, value] of Object.entries(fields)) {
      body.append(key, String(value));
    }
    return this.request(path, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });
  }
}

// ---------------------------------------------------------------------------
// reading the deck list and the card forms out of a rendered page
// ---------------------------------------------------------------------------

export function deckIdFrom(href) {
  const m = /\/decks\/([A-Za-z0-9_-]+)/.exec(String(href || ''));
  return m ? m[1] : null;
}

// A link that opens a deck page (not its edit/study/delete sub-page).
export function isDeckPageHref(href) {
  const path = String(href || '').split('#')[0].split('?')[0];
  return /\/decks\/[A-Za-z0-9_-]+\/?$/.test(path);
}

export function deckHrefFor(html, name) {
  for (const m of String(html).matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
    const href = parseAttrs(m[1]).href || '';
    if (!isDeckPageHref(href)) continue;
    if (stripTags(m[2]).includes(name)) return href;
  }
  // The deck may also be opened through a block (list item, row, tile) that
  // holds both its name and the link/GET-form to its page.
  const blockRe =
    /<(li|tr|div|article|section|td)\b[^>]*>([\s\S]*?)<\/\1>/gi;
  let m;
  while ((m = blockRe.exec(String(html))) !== null) {
    const block = m[2];
    if (!stripTags(block).includes(name)) continue;
    const a = /<a\b[^>]*href\s*=\s*"([^"]*\/decks\/[A-Za-z0-9_-]+\/?)"/i.exec(block);
    if (a) return a[1];
    const f = /<form\b[^>]*action\s*=\s*"([^"]*\/decks\/[A-Za-z0-9_-]+\/?)"/i.exec(block);
    if (f) return f[1];
  }
  return null;
}

export function listEntryFor(html, name) {
  const blockRe = /<(li|tr|div|article|section|p|td)\b[^>]*>([\s\S]*?)<\/\1>/gi;
  let best = null;
  let m;
  while ((m = blockRe.exec(String(html))) !== null) {
    const text = stripTags(m[2]);
    if (text.includes(name) && (best === null || text.length < best.length)) best = text;
  }
  if (best !== null) return best;
  const flat = stripTags(html);
  const at = flat.indexOf(name);
  if (at < 0) return null;
  return flat.slice(at, at + name.length + 40);
}

export function cardCountIn(text) {
  if (!text) return null;
  const a = /(\d+)\s*cards?\b/i.exec(text);
  if (a) return Number(a[1]);
  const b = /cards?\s*[:=]?\s*(\d+)/i.exec(text);
  if (b) return Number(b[1]);
  return null;
}

export function cardsFromEditPage(html) {
  const forms = parseForms(html).filter((f) => /\/cards\/[^/]+\/edit/.test(f.action));
  const byId = new Map();
  for (const form of forms) {
    const m = /\/cards\/([^/]+)\/edit/.exec(form.action);
    if (!m) continue;
    const value = (name) => {
      const input = form.inputs.find((i) => i.name === name);
      return input ? input.value : undefined;
    };
    if (!byId.has(m[1])) {
      byId.set(m[1], {
        id: m[1],
        front: value('front'),
        back: value('back'),
        note: value('note'),
      });
    }
  }
  return [...byId.values()];
}

// ---------------------------------------------------------------------------
// the flows
// ---------------------------------------------------------------------------

// Creates a deck through the home page form and returns the id of the new deck,
// read from the home page list that is shown afterwards.
export async function createDeck(visitor, name) {
  const res = await visitor.post('/decks', { name });
  let html;
  if (isRedirect(res.status)) {
    const page = await visitor.get(res.location || '/');
    expect(page.status, `page after creating a deck: ${snippet(page.text)}`).toBe(200);
    html = page.text;
  } else {
    expect(res.status, `create deck body: ${snippet(res.text)}`).toBe(200);
    html = res.text;
  }

  const href = deckHrefFor(html, name);
  expect(
    href,
    `a way to open the newly created deck "${name}" on the deck list; page was: ${snippet(html, 1500)}`,
  ).toBeTruthy();
  const id = deckIdFrom(href);
  expect(id, `deck id in "${href}"`).toBeTruthy();
  return id;
}

export function addCard(visitor, deckId, { front, back, note }) {
  const fields = { front, back };
  if (note !== undefined) fields.note = note;
  return visitor.post(`/decks/${deckId}/cards`, fields);
}

export function editCard(visitor, cardId, { front, back, note }) {
  const fields = { front, back };
  if (note !== undefined) fields.note = note;
  return visitor.post(`/cards/${cardId}/edit`, fields);
}

export function frontIn(html, fronts) {
  for (const front of fronts) {
    if (html.includes(front)) return front;
  }
  return null;
}

export async function startStudy(visitor, deckId, { all = false } = {}) {
  const res = await visitor.post(`/decks/${deckId}/${all ? 'study-all' : 'study'}`, {});
  if (isRedirect(res.status)) {
    const page = await visitor.get(res.location || `/decks/${deckId}/study`);
    expect(page.status, `study page body: ${snippet(page.text)}`).toBe(200);
    return page;
  }
  expect(res.status, `study response body: ${snippet(res.text)}`).toBe(200);
  return res;
}

export async function flipCurrent(visitor, deckId) {
  const res = await visitor.get(`/decks/${deckId}/study/flip`);
  expect(res.status, `flip page body: ${snippet(res.text)}`).toBe(200);
  return res;
}

// Flips the current card and answers it through the answer form the page offers.
export async function answerCurrent(visitor, deckId, knewIt) {
  const flipped = await flipCurrent(visitor, deckId);
  const forms = parseForms(flipped.text).filter((f) => /\/study\/answer/.test(f.action));
  expect(forms.length, `no answer form on flip page: ${snippet(flipped.text, 800)}`).toBeGreaterThan(0);

  let target = null;
  for (const form of forms) {
    for (const button of form.buttons) {
      const label = `${button.text} ${button.value}`.toLowerCase();
      const saysKnew = /\bknew\b/.test(label);
      const saysDidnt = NOT_KNEW_RE.test(label);
      if (knewIt && saysKnew && !saysDidnt) target = { form, button };
      if (!knewIt && saysDidnt) target = { form, button };
    }
  }
  if (!target) {
    target = { form: forms[0], button: { name: 'knewIt', value: knewIt ? 'true' : 'false' } };
  }

  const body = new URLSearchParams();
  for (const input of target.form.inputs) {
    if (input.name) body.append(input.name, input.value);
  }
  if (target.button.name) body.append(target.button.name, target.button.value);
  if (!body.has('knewIt') && !target.button.name) {
    body.append('knewIt', knewIt ? 'true' : 'false');
  }

  const action = new URL(
    target.form.action || `/decks/${deckId}/study/answer`,
    new URL(`/decks/${deckId}/study/flip`, BASE),
  );
  const res = await visitor.request(action, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  expect(res.status, `answer response body: ${snippet(res.text, 800)}`).toBe(200);
  return res;
}

export async function addCardOk(visitor, deckId, fields) {
  const res = await addCard(visitor, deckId, fields);
  expect(isRedirect(res.status), `add card body: ${snippet(res.text)}`).toBe(true);
  return res;
}

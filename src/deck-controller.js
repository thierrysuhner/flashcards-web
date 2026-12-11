import { ValidationError } from './input-validator.js';
import { OwnershipError } from './deck-service.js';
import { DeckService } from './deck-service.js';
import { VisitorSessionMiddleware } from './visitor-session-middleware.js';

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[character]));
}

function page(title, body) {
  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><title>${escapeHtml(title)}</title></head>
<body>${body}</body>
</html>`;
}

/**
 * Implements: UC-01, UC-05, UC-06
 */
export class DeckController {
  constructor(visitorSessionMiddleware, deckService) {
    this.visitorSessionMiddleware = visitorSessionMiddleware;
    this.deckService = deckService;
  }

  #homePage(decks, errorMessage) {
    const items = decks.map((deck) => {
      const dueText = deck.dueCount > 0 ? `${deck.dueCount} due` : 'nothing due';
      return `<li><a href="/decks/${escapeHtml(deck.id)}">${escapeHtml(deck.name)}</a> - ${deck.cardCount} card(s) - ${dueText}</li>`;
    }).join('');

    const body = `
<h1>Decks</h1>
${errorMessage ? `<p class="error">${escapeHtml(errorMessage)}</p>` : ''}
<form method="post" action="/decks">
  <label>Deck name <input type="text" name="name"></label>
  <button type="submit">Create deck</button>
</form>
<ul>${items || '<li>No decks yet.</li>'}</ul>`;

    return page('Decks', body);
  }

  #renderMessage(response, status, message) {
    const body = `<h1>${status}</h1><p>${escapeHtml(message)}</p><p><a href="/">Back to all decks</a></p>`;
    response.status(status).send(page(String(status), body));
  }

  /**
   * Implements: UC-01, UC-02, SC-01, REQ-001-AC1, REQ-001-AC2, REQ-016-AC1, REQ-005-AC3, REQ-005-AC4
   */
  createDeck(request, response) {
    const visitorSessionMiddleware = this.visitorSessionMiddleware;
    const deckService = this.deckService;
    const visitorId = visitorSessionMiddleware.resolveVisitor(request, response);

    try {
      deckService.createDeck(request.body?.name, visitorId);
    } catch (error) {
      if (error instanceof ValidationError) {
        const decks = deckService.listDecks(visitorId, new Date());
        response.status(400).send(this.#homePage(decks, error.message));
        return;
      }
      throw error;
    }

    response.redirect('/');
  }

  /**
   * Implements: UC-06, SC-06, REQ-005-AC2
   */
  showDeck(request, response) {
    const visitorSessionMiddleware = this.visitorSessionMiddleware;
    const deckService = this.deckService;
    const visitorId = visitorSessionMiddleware.resolveVisitor(request, response);
    const deck = deckService.getDeck(request.params.id);

    if (!deck) {
      this.#renderMessage(response, 404, 'Deck not found');
      return;
    }

    const ownerActions = deck.isOwnedBy(visitorId)
      ? `<p><a href="/decks/${escapeHtml(deck.id)}/edit">Edit cards</a></p>
<form method="post" action="/decks/${escapeHtml(deck.id)}/delete">
  <button type="submit">Delete deck</button>
</form>`
      : '';

    const body = `
<h1>${escapeHtml(deck.name)}</h1>
<p>${deck.cardCount} card(s)</p>
<form method="post" action="/decks/${escapeHtml(deck.id)}/study">
  <button type="submit">Study</button>
</form>
${ownerActions}
<p><a href="/">Back to all decks</a></p>`;

    response.send(page(deck.name, body));
  }

  /**
   * Implements: UC-05, SC-05, REQ-004-AC1, REQ-004-AC2
   */
  deleteDeck(request, response) {
    const visitorSessionMiddleware = this.visitorSessionMiddleware;
    const deckService = this.deckService;
    const visitorId = visitorSessionMiddleware.resolveVisitor(request, response);

    const deck = deckService.getDeck(request.params.id);
    if (!deck) {
      this.#renderMessage(response, 404, 'Deck not found');
      return;
    }

    try {
      deckService.deleteDeck(request.params.id, visitorId);
    } catch (error) {
      if (error instanceof OwnershipError) {
        this.#renderMessage(response, 403, error.message);
        return;
      }
      throw error;
    }

    response.redirect('/');
  }
}
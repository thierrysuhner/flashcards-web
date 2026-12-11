import { ValidationError } from './input-validator.js';
import { OwnershipError } from './deck-service.js';
import { DeckService } from './deck-service.js';
import { CardService } from './card-service.js';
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
 * Implements: UC-02, UC-03, UC-04
 */
export class CardController {
  constructor(visitorSessionMiddleware, deckService, cardService, cardRepository) {
    this.visitorSessionMiddleware = visitorSessionMiddleware;
    this.deckService = deckService;
    this.cardService = cardService;
    this.cardRepository = cardRepository;
  }

  #renderRefusal(response, status, message) {
    const body = `<h1>${status}</h1><p>${escapeHtml(message)}</p><p><a href="/">Back to all decks</a></p>`;
    response.status(status).send(page(String(status), body));
  }

  #renderEditPage(response, status, deck, cards, errorMessage) {
    const items = cards.map((card) => `<li>
  <form method="post" action="/cards/${escapeHtml(card.id)}/edit">
    <input type="hidden" name="deckId" value="${escapeHtml(deck.id)}">
    <label>Front <input type="text" name="front" value="${escapeHtml(card.front)}"></label>
    <label>Back <input type="text" name="back" value="${escapeHtml(card.back)}"></label>
    <label>Note <input type="text" name="note" value="${escapeHtml(card.note ?? '')}"></label>
    <button type="submit">Save card</button>
  </form>
  <form method="post" action="/cards/${escapeHtml(card.id)}/delete">
    <input type="hidden" name="deckId" value="${escapeHtml(deck.id)}">
    <button type="submit">Delete card</button>
  </form>
</li>`).join('');

    const body = `
<h1>Cards of ${escapeHtml(deck.name)}</h1>
${errorMessage ? `<p class="error">${escapeHtml(errorMessage)}</p>` : ''}
<p>${deck.cardCount} card(s)</p>
<ul>${items || '<li>No cards yet.</li>'}</ul>
<h2>Add a card</h2>
<form method="post" action="/decks/${escapeHtml(deck.id)}/cards">
  <label>Front <input type="text" name="front"></label>
  <label>Back <input type="text" name="back"></label>
  <label>Note <input type="text" name="note"></label>
  <button type="submit">Add card</button>
</form>
<p><a href="/decks/${escapeHtml(deck.id)}">Back to the deck</a></p>`;

    response.status(status).send(page(`Cards of ${deck.name}`, body));
  }

  /**
   * Implements: UC-02, UC-03, UC-04, SC-02, REQ-003-AC2
   */
  showEditPage(request, response) {
    const visitorSessionMiddleware = this.visitorSessionMiddleware;
    const deckService = this.deckService;
    const cardService = this.cardService;
    const visitorId = visitorSessionMiddleware.resolveVisitor(request, response);
    const deckId = request.params.id;

    if (!deckService.getDeck(deckId)) {
      this.#renderRefusal(response, 405, 'Deck not found');
      return;
    }

    let deck;
    let cards;
    try {
      deck = deckService.requireOwner(deckId, visitorId);
      cards = cardService.listCards(deckId, visitorId);
    } catch (error) {
      if (error instanceof OwnershipError) {
        this.#renderRefusal(response, 403, error.message);
        return;
      }
      throw error;
    }

    this.#renderEditPage(response, 200, deck, cards, null);
  }

  /**
   * Implements: UC-02, UC-01, SC-02, REQ-002-AC1, REQ-002-AC2, REQ-016-AC2, REQ-016-AC3, REQ-016-AC4
   */
  addCard(request, response) {
    const visitorSessionMiddleware = this.visitorSessionMiddleware;
    const deckService = this.deckService;
    const cardService = this.cardService;
    const visitorId = visitorSessionMiddleware.resolveVisitor(request, response);
    const deckId = request.params.id;

    if (!deckService.getDeck(deckId)) {
      this.#renderRefusal(response, 404, 'Deck not found');
      return;
    }

    try {
      cardService.addCard(deckId, visitorId, request.body?.front, request.body?.back, request.body?.note);
    } catch (error) {
      if (error instanceof ValidationError) {
        const deck = deckService.requireOwner(deckId, visitorId);
        const cards = cardService.listCards(deckId, visitorId);
        this.#renderEditPage(response, 400, deck, cards, error.message);
        return;
      }
      if (error instanceof OwnershipError) {
        this.#renderRefusal(response, 403, error.message);
        return;
      }
      throw error;
    }

    response.redirect(`/decks/${encodeURIComponent(deckId)}/edit`);
  }

  /**
   * Implements: UC-03, UC-04, UC-01, UC-02, SC-03, REQ-003-AC1, REQ-013-AC1, REQ-016-AC2
   */
  updateCard(request, response) {
    const visitorSessionMiddleware = this.visitorSessionMiddleware;
    const deckService = this.deckService;
    const cardService = this.cardService;
    const visitorId = visitorSessionMiddleware.resolveVisitor(request, response);
    const cardId = request.params.cardId;
    const deckId = request.body?.deckId ?? null;

    if (!this.cardRepository.findById(cardId)) {
      this.#renderRefusal(response, 404, 'Card not found');
      return;
    }

    let card;
    let failure = null;
    try {
      card = cardService.updateCard(cardId, visitorId, request.body?.front, request.body?.back, request.body?.note);
    } catch (error) {
      if (!(error instanceof ValidationError) && !(error instanceof OwnershipError)) {
        throw error;
      }
      failure = error;
    }

    if (!failure) {
      response.redirect(`/decks/${encodeURIComponent(card.deckId)}/edit`);
      return;
    }

    if (failure instanceof OwnershipError) {
      this.#renderRefusal(response, 403, failure.message);
      return;
    }

    const deck = deckService.getDeck(deckId);
    if (!deck) {
      this.#renderRefusal(response, 400, failure.message);
      return;
    }
    const cards = cardService.listCards(deckId, visitorId);
    this.#renderEditPage(response, 400, deck, cards, failure.message);
  }

  /**
   * Implements: UC-04, UC-03, SC-04, REQ-003-AC2, REQ-013-AC2
   */
  deleteCard(request, response) {
    const visitorSessionMiddleware = this.visitorSessionMiddleware;
    const cardService = this.cardService;
    const visitorId = visitorSessionMiddleware.resolveVisitor(request, response);
    const cardId = request.params.cardId;
    const deckId = request.body?.deckId ?? null;

    if (!this.cardRepository.findById(cardId)) {
      this.#renderRefusal(response, 404, 'Card not found');
      return;
    }

    try {
      cardService.deleteCard(cardId, visitorId);
    } catch (error) {
      if (error instanceof OwnershipError) {
        this.#renderRefusal(response, 403, error.message);
        return;
      }
      throw error;
    }

    if (deckId) {
      response.redirect(`/decks/${encodeURIComponent(deckId)}/edit`);
    } else {
      response.redirect('/');
    }
  }
}
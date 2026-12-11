import { DeckNotFoundError, SessionError } from './study-session-service.js';
import { StudySessionService } from './study-session-service.js';
import { VisitorSessionMiddleware } from './visitor-session-middleware.js';
import { DeckService } from './deck-service.js';
import { CardService } from './card-service.js';
import { CardRepository } from './card-repository.js';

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
 * Implements: UC-07, UC-08
 */
export class StudyController {
  constructor(visitorSessionMiddleware, deckService, studySessionService, cardService) {
    this.visitorSessionMiddleware = visitorSessionMiddleware;
    this.deckService = deckService;
    this.studySessionService = studySessionService;
    this.cardService = cardService;
  }

  #renderMessage(response, status, message, extraBody = '') {
    const body = `<h1>${status}</h1><p>${escapeHtml(message)}</p>${extraBody}<p><a href="/">Back to all decks</a></p>`;
    response.status(status).send(page(String(status), body));
  }

  #parseKnewIt(value) {
    if (value === true) {
      return true;
    }
    const text = String(value ?? '').toLowerCase();
    return text === 'true' || text === 'on' || text === '1' || text === 'yes';
  }

  #renderNoDue(response, deck, deckId) {
    const body = `
<h1>${escapeHtml(deck.name)}</h1>
<p>No card is due today</p>
<form method="post" action="/decks/${escapeHtml(deckId)}/study-all">
  <button type="submit">Study all cards anyway</button>
</form>
<p><a href="/decks/${escapeHtml(deckId)}">Back to the deck</a></p>`;
    response.send(page(deck.name, body));
  }

  /**
   * Implements: UC-07, SC-07, REQ-006-AC1, REQ-006-AC2, REQ-017-AC1
   */
  startSession(request, response) {
    const visitorSessionMiddleware = this.visitorSessionMiddleware;
    const deckService = this.deckService;
    const studySessionService = this.studySessionService;
    const visitorId = visitorSessionMiddleware.resolveVisitor(request, response);
    const deckId = request.params.id;

    const deck = deckService.getDeck(deckId);
    if (!deck) {
      this.#renderMessage(response, 404, 'Deck not found');
      return;
    }

    let session;
    try {
      session = studySessionService.startSession(deckId, visitorId, false);
    } catch (error) {
      if (error instanceof DeckNotFoundError) {
        this.#renderMessage(response, 404, error.message);
        return;
      }
      throw error;
    }

    if (!session.hasDueCards()) {
      this.#renderNoDue(response, deck, deckId);
      return;
    }

    this.showCard(request, response);
  }

  /**
   * Implements: UC-07, SC-09, REQ-006-AC2, REQ-018-AC1
   */
  startAllCards(request, response) {
    const visitorSessionMiddleware = this.visitorSessionMiddleware;
    const studySessionService = this.studySessionService;
    const visitorId = visitorSessionMiddleware.resolveVisitor(request, response);
    const deckId = request.params.id;

    let session;
    try {
      session = studySessionService.startSession(deckId, visitorId, true);
    } catch (error) {
      if (error instanceof DeckNotFoundError) {
        this.#renderMessage(response, 404, error.message);
        return;
      }
      throw error;
    }

    if (session.queue.length === 0) {
      this.#renderMessage(response, 400, 'This deck has no cards');
      return;
    }

    this.showCard(request, response);
  }

  /**
   * Implements: UC-07, UC-08, SC-07, SC-08, SC-09, REQ-007-AC1
   */
  showCard(request, response) {
    const visitorSessionMiddleware = this.visitorSessionMiddleware;
    const studySessionService = this.studySessionService;
    const visitorId = visitorSessionMiddleware.resolveVisitor(request, response);
    const deckId = request.params.id;

    const session = studySessionService.getSession(deckId, visitorId);
    if (!session) {
      this.#renderMessage(response, 404, 'No study session is running for this deck');
      return;
    }

    if (!session.hasDueCards()) {
      const deck = this.deckService.getDeck(deckId);
      if (!deck) {
        response.redirect(`/decks/${encodeURIComponent(deckId)}`);
        return;
      }
      this.#renderNoDue(response, deck, deckId);
      return;
    }

    const card = session.nextCard();
    if (!card) {
      response.redirect(`/decks/${encodeURIComponent(deckId)}`);
      return;
    }

    const body = `
<h1>Study</h1>
<p class="front">${escapeHtml(card.front)}</p>
<p><a href="/decks/${escapeHtml(deckId)}/study/flip">Flip card</a></p>`;

    response.send(page('Study', body));
  }

  /**
   * Implements: UC-08, UC-02, SC-08, REQ-007-AC2, REQ-002-AC3
   */
  flipCard(request, response) {
    const visitorSessionMiddleware = this.visitorSessionMiddleware;
    const studySessionService = this.studySessionService;
    const visitorId = visitorSessionMiddleware.resolveVisitor(request, response);
    const deckId = request.params.id;

    if (!this.deckService.getDeck(deckId)) {
      this.#renderMessage(response, 404, 'Deck not found');
      return;
    }

    const session = studySessionService.getSession(deckId, visitorId);
    if (!session || session.isFinished()) {
      this.#renderMessage(response, 404, 'No study session is running for this deck');
      return;
    }

    const card = session.nextCard();
    if (!card) {
      response.redirect(`/decks/${encodeURIComponent(deckId)}`);
      return;
    }

    const noteBlock = card.hasNote() ? `<p class="note">${escapeHtml(card.note)}</p>` : '';
    const body = `
<h1>Study</h1>
<p class="front">${escapeHtml(card.front)}</p>
<p class="back">${escapeHtml(card.back)}</p>
${noteBlock}
<form method="post" action="/decks/${escapeHtml(deckId)}/study/answer">
  <input type="hidden" name="cardId" value="${escapeHtml(card.id)}">
  <button type="submit" name="knewIt" value="true">knew it</button>
  <button type="submit" name="knewIt" value="false">didn't know it</button>
</form>`;

    response.send(page('Study', body));
  }

  /**
   * Implements: UC-08, UC-07, SC-08, SC-09, REQ-008-AC1, REQ-009-AC2, REQ-010-AC1, REQ-010-AC2
   */
  answerCard(request, response) {
    const visitorSessionMiddleware = this.visitorSessionMiddleware;
    const studySessionService = this.studySessionService;
    const visitorId = visitorSessionMiddleware.resolveVisitor(request, response);
    const deckId = request.params.id;
    const cardId = request.body?.cardId;
    const knewIt = this.#parseKnewIt(request.body?.knewIt);

    if (!this.deckService.getDeck(deckId)) {
      this.#renderMessage(response, 404, 'Deck not found');
      return;
    }
    if (!studySessionService.getSession(deckId, visitorId)) {
      this.#renderMessage(response, 404, 'No study session is running for this deck');
      return;
    }

    let result;
    try {
      result = studySessionService.answerCard(deckId, visitorId, cardId, knewIt);
    } catch (error) {
      if (error instanceof DeckNotFoundError) {
        this.#renderMessage(response, 404, error.message);
        return;
      }
      if (error instanceof SessionError) {
        this.#renderMessage(response, 400, error.message, `<p><a href="/decks/${escapeHtml(deckId)}">Back to the deck</a></p>`);
        return;
      }
      throw error;
    }

    const session = studySessionService.getSession(deckId, visitorId);

    if (result.finished || !session || session.isFinished()) {
      const body = `
<h1>Session finished</h1>
<p>All cards of this session were answered 'knew it'.</p>
<p><a href="/decks/${escapeHtml(deckId)}">Back to the deck</a></p>`;
      response.send(page('Session finished', body));
      return;
    }

    this.showCard(request, response);
  }
}
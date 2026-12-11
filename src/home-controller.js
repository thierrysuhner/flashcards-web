import { VisitorSessionMiddleware } from './visitor-session-middleware.js';
import { DeckService } from './deck-service.js';

function escapeHtml(value) {
  return String(value === null || value === undefined ? '' : value).replace(/[&<>"']/g, function (character) {
    return {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    }[character];
  });
}

function page(title, body) {
  return '<!DOCTYPE html>\n'
    + '<html lang="en">\n'
    + '<head><meta charset="utf-8"><title>' + escapeHtml(title) + '</title></head>\n'
    + '<body>' + body + '</body>\n'
    + '</html>';
}

/**
 * Implements: UC-06
 */
export class HomeController {
  constructor(visitorSessionMiddleware, deckService) {
    this.visitorSessionMiddleware = visitorSessionMiddleware;
    this.deckService = deckService;
  }

  /**
   * Implements: UC-01, UC-06, UC-09, SC-01, SC-06, REQ-005-AC1, REQ-005-AC2, REQ-005-AC3, REQ-005-AC4, REQ-001-AC2, REQ-012-AC2
   */
  showHome(request, response) {
    const visitorSessionMiddleware = this.visitorSessionMiddleware;
    const deckService = this.deckService;
    const visitorId = visitorSessionMiddleware.resolveVisitor(request, response);
    const today = new Date();
    const decks = deckService.listDecks(visitorId, today);

    let items = '';
    for (let index = 0; index < decks.length; index += 1) {
      const deck = decks[index];
      const dueText = deck.dueCount > 0 ? deck.dueCount + ' due' : 'nothing due';
      items += '<li><a href="/decks/' + escapeHtml(deck.id) + '">' + escapeHtml(deck.name) + '</a> - ' + deck.cardCount + ' card(s) - ' + dueText + '</li>';
    }

    const body = '<h1>Decks</h1>'
      + '<form method="post" action="/decks">'
      + '<label>Deck name <input type="text" name="name"></label> '
      + '<button type="submit">Create deck</button>'
      + '</form>'
      + '<ul>' + (items || '<li>No decks yet.</li>') + '</ul>';

    response.send(page('Decks', body));
  }
}
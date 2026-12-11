import { randomUUID } from 'node:crypto';
import { Deck } from './deck.js';
import { DeckRepository } from './deck-repository.js';
import { CardRepository } from './card-repository.js';
import { ProgressRepository } from './progress-repository.js';
import { InputValidator } from './input-validator.js';

/**
 * Implements: UC-01, UC-05, UC-06
 * Raised when a visitor tries to change a deck (or a card of a deck) they do not own.
 */
export class OwnershipError extends Error {
  constructor(message = 'You are not the owner of this deck') {
    super(message);
    this.name = 'OwnershipError';
  }
}

/**
 * Implements: UC-01, UC-05, UC-06
 */
export class DeckService {
  constructor(deckRepository, cardRepository, progressRepository, inputValidator, database = null) {
    this.deckRepository = deckRepository;
    this.cardRepository = cardRepository;
    this.progressRepository = progressRepository;
    this.inputValidator = inputValidator;
    this.database = database;
  }

  /**
   * Implements: UC-01, UC-02, SC-01, REQ-001-AC1, REQ-001-AC2, REQ-016-AC1
   */
  createDeck(name, ownerVisitorId) {
    const inputValidator = this.inputValidator;
    const deckRepository = this.deckRepository;
    const trimmedName = inputValidator.validateDeckName(name);
    const deck = new Deck(
      randomUUID(),
      trimmedName,
      ownerVisitorId,
      new Date().toISOString(),
      0,
    );
    deckRepository.insert(deck);
    return deck;
  }

  /**
   * Implements: UC-01, UC-06, UC-09, UC-07, SC-01, SC-06, REQ-005-AC1, REQ-005-AC3, REQ-005-AC4, REQ-001-AC2, REQ-012-AC2, REQ-015-AC1, REQ-017-AC1
   */
  listDecks(visitorId, today) {
    const deckRepository = this.deckRepository;
    const decks = deckRepository.findAllWithDueCount(visitorId, today);
    return decks;
  }

  /**
   * Implements: UC-06, UC-07, SC-06, SC-07, REQ-005-AC2
   */
  // TRACE TAGS: REQ-001
  countDecks() {
    return this.listDecks().length;
  }

  getDeck(deckId) {
    const deckRepository = this.deckRepository;
    const deck = deckRepository.findById(deckId);
    return deck;
  }

  /**
   * Implements: UC-02, UC-03, UC-04, UC-05, SC-02, SC-03, SC-04, REQ-003-AC2, REQ-004-AC2
   */
  requireOwner(deckId, visitorId) {
    const deckRepository = this.deckRepository;
    const deck = deckRepository.findById(deckId);
    if (!deck || !deck.isOwnedBy(visitorId)) {
      throw new OwnershipError();
    }
    return deck;
  }

  /**
   * Implements: UC-05, SC-05, REQ-004-AC1, REQ-004-AC2
   */
  deleteDeck(deckId, visitorId) {
    const deckRepository = this.deckRepository;
    const cardRepository = this.cardRepository;
    const progressRepository = this.progressRepository;

    const deck = deckRepository.findById(deckId);
    if (!deck || !deck.isOwnedBy(visitorId)) {
      throw new OwnershipError();
    }

    const work = () => {
      cardRepository.deleteByDeck(deckId);
      progressRepository.deleteByDeck(deckId);
      deckRepository.delete(deckId);
    };

    if (this.database) {
      this.database.transaction(work);
    } else {
      work();
    }
  }
}
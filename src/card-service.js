import { randomUUID } from 'node:crypto';
import { Card } from './card.js';
import { OwnershipError } from './deck-service.js';
import { DeckService } from './deck-service.js';
import { CardRepository } from './card-repository.js';
import { ProgressRepository } from './progress-repository.js';
import { InputValidator } from './input-validator.js';

/**
 * Implements: UC-02, UC-03, UC-04
 */
export class CardService {
  constructor(cardRepository, deckService, progressRepository, inputValidator, database = null) {
    this.cardRepository = cardRepository;
    this.deckService = deckService;
    this.progressRepository = progressRepository;
    this.inputValidator = inputValidator;
    this.database = database;
  }

  /**
   * Implements: UC-02, UC-03, UC-04, SC-02, REQ-003-AC2
   */
  listCards(deckId, visitorId) {
    const deckService = this.deckService;
    const cardRepository = this.cardRepository;
    deckService.requireOwner(deckId, visitorId);
    const cards = cardRepository.findByDeck(deckId);
    return cards;
  }

  /**
   * Implements: UC-02, UC-01, SC-02, REQ-002-AC1, REQ-002-AC2, REQ-016-AC2, REQ-016-AC3, REQ-016-AC4
   */
  addCard(deckId, visitorId, front, back, note) {
    const deckService = this.deckService;
    const inputValidator = this.inputValidator;
    const cardRepository = this.cardRepository;

    deckService.requireOwner(deckId, visitorId);

    const input = inputValidator.validateCardInput(front, back, note);
    const card = new Card(randomUUID(), deckId, input.front, input.back, input.note);
    cardRepository.insert(card);
    return card;
  }

  /**
   * Implements: UC-03, UC-04, UC-01, UC-02, SC-03, REQ-003-AC1, REQ-013-AC1, REQ-016-AC2, REQ-016-AC4
   */
  updateCard(cardId, visitorId, front, back, note) {
    const cardRepository = this.cardRepository;
    const deckService = this.deckService;
    const inputValidator = this.inputValidator;

    const card = cardRepository.findById(cardId);
    if (!card) {
      throw new OwnershipError('Card not found');
    }

    deckService.requireOwner(card.deckId, visitorId);

    const input = inputValidator.validateCardInput(front, back, note);
    cardRepository.updateTexts(cardId, input.front, input.back, input.note);

    return new Card(card.id, card.deckId, input.front, input.back, input.note);
  }

  /**
   * Implements: UC-04, UC-03, SC-04, REQ-003-AC2, REQ-013-AC2
   */
  deleteCard(cardId, visitorId) {
    const cardRepository = this.cardRepository;
    const deckService = this.deckService;
    const progressRepository = this.progressRepository;

    const card = cardRepository.findById(cardId);
    if (!card) {
      throw new OwnershipError('Card not found');
    }

    deckService.requireOwner(card.deckId, visitorId);

    const work = () => {
      cardRepository.delete(cardId);
      progressRepository.deleteByCard(cardId);
    };

    if (this.database) {
      this.database.transaction(work);
    } else {
      work();
    }
  }
}
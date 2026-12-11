import { StudySession } from './study-session.js';
import { ProgressRepository } from './progress-repository.js';
import { CardRepository } from './card-repository.js';
import { DeckRepository } from './deck-repository.js';
import { ReviewScheduler } from './review-scheduler.js';

/**
 * Implements: UC-07, UC-08
 * Raised when the requested deck does not exist.
 */
export class DeckNotFoundError extends Error {
  constructor(message = 'Deck not found') {
    super(message);
    this.name = 'DeckNotFoundError';
  }
}

/**
 * Implements: UC-07, UC-08
 * Raised when a card is answered that is not part of the current session.
 */
export class SessionError extends Error {
  constructor(message = 'The card is not part of the current session') {
    super(message);
    this.name = 'SessionError';
  }
}

/**
 * Implements: UC-07, UC-08
 */
export class StudySessionService {
  constructor(progressRepository, cardRepository, reviewScheduler, deckRepository = null, deferDistance = 5) {
    this.sessions = new Map();
    this.deferDistance = deferDistance;
    this.progressRepository = progressRepository;
    this.cardRepository = cardRepository;
    this.reviewScheduler = reviewScheduler;
    this.deckRepository = deckRepository;
  }

  #key(deckId, visitorId) {
    return `${visitorId}::${deckId}`;
  }

  /**
   * Implements: UC-07, SC-07, SC-09, REQ-006-AC1, REQ-006-AC2, REQ-017-AC1, REQ-018-AC1
   */
  startSession(deckId, visitorId, includeAllCards) {
    const deckRepository = this.deckRepository;
    const progressRepository = this.progressRepository;
    const cardRepository = this.cardRepository;

    if (deckRepository && !deckRepository.findById(deckId)) {
      throw new DeckNotFoundError();
    }

    let queue;
    let recordProgress;
    if (includeAllCards) {
      queue = cardRepository.findIdsByDeck(deckId);
      recordProgress = false;
    } else {
      queue = progressRepository.findDueCardIds(deckId, visitorId, new Date());
      recordProgress = true;
    }

    const session = new StudySession(deckId, visitorId, recordProgress, queue, cardRepository);
    this.sessions.set(this.#key(deckId, visitorId), session);
    return session;
  }

  /**
   * Implements: UC-07, UC-08, UC-09, SC-07, SC-08, SC-09, REQ-012-AC1
   */
  getSession(deckId, visitorId) {
    const session = this.sessions.get(this.#key(deckId, visitorId));
    return session === undefined ? null : session;
  }

  /**
   * Implements: UC-08, UC-07, UC-09, UC-06, SC-08, SC-09, REQ-008-AC1, REQ-008-AC2, REQ-008-AC3, REQ-009-AC1, REQ-009-AC2, REQ-009-AC3, REQ-010-AC1, REQ-010-AC2, REQ-012-AC1, REQ-017-AC2, REQ-018-AC1, REQ-018-AC2, REQ-015-AC2
   */
  answerCard(deckId, visitorId, cardId, knewIt) {
    const progressRepository = this.progressRepository;
    const reviewScheduler = this.reviewScheduler;

    const session = this.getSession(deckId, visitorId);
    if (!session) {
      throw new SessionError();
    }
    const currentCard = session.nextCard();
    if (!currentCard || currentCard.id !== cardId) {
      throw new SessionError();
    }

    if (session.recordProgress) {
      const existing = progressRepository.findByVisitorAndCard(visitorId, cardId);
      const currentLevel = existing ? existing.level : 0;
      const progress = reviewScheduler.scheduleNext(currentLevel, knewIt, new Date());
      progress.visitorId = visitorId;
      progress.cardId = cardId;
      progressRepository.save(progress);
    }

    session.submitAnswer(cardId, knewIt);

    return {
      finished: session.isFinished(),
      nextCard: session.nextCard(),
      session,
    };
  }
}
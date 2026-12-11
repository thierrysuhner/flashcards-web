const DEFER_DISTANCE = 5;

/**
 * Implements: UC-07, UC-08
 */
export class StudySession {
  constructor(deckId = null, visitorId = null, recordProgress = true, queue = [], cardRepository = null) {
    this.deckId = deckId;
    this.visitorId = visitorId;
    this.recordProgress = recordProgress;
    this.queue = [...queue];
    this.deferred = [];
    this.answersSinceDefer = 0;
    this.cardRepository = cardRepository;
  }

  /**
   * Implements: UC-07, UC-08, UC-03, UC-04, SC-07, SC-08, SC-09, REQ-010-AC1, REQ-017-AC1, REQ-007-AC1, REQ-003-AC1
   */
  nextCard() {
    if (this.isFinished()) {
      return null;
    }
    const firstId = this.queue[0];
    if (firstId === undefined) {
      return null;
    }
    return this.cardRepository.findById(firstId);
  }

  /**
   * Implements: UC-08, UC-07, SC-08, SC-09, REQ-009-AC2, REQ-010-AC1, REQ-010-AC2
   */
  submitAnswer(cardId, knewIt) {
    const index = this.queue.indexOf(cardId);
    if (index === -1) {
      return;
    }
    this.queue.splice(index, 1);

    if (knewIt) {
      this.answersSinceDefer += 1;
    } else {
      this.deferred.push(cardId);
      this.answersSinceDefer = 0;
    }

    if (this.deferred.length > 0 && this.answersSinceDefer >= DEFER_DISTANCE) {
      this.queue.unshift(...this.deferred);
      this.deferred = [];
      this.answersSinceDefer = 0;
    }

    if (this.queue.length === 0 && this.deferred.length > 0) {
      this.queue.push(...this.deferred);
      this.deferred = [];
      this.answersSinceDefer = 0;
    }
  }

  /**
   * Implements: UC-08, UC-07, SC-08, SC-09, REQ-010-AC1, REQ-010-AC2
   */
  isFinished() {
    return this.queue.length === 0 && this.deferred.length === 0;
  }

  /**
   * Implements: UC-07, REQ-006-AC2
   */
  hasDueCards() {
    return this.queue.length > 0;
  }
}

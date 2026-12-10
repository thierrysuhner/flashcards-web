const DEFER_DISTANCE = 5;

/**
 * Implements: UC-07, UC-08
 */
export class StudySession {
  constructor(deckId = null, visitorId = null, recordProgress = true, queue = []) {
    this.deckId = deckId;
    this.visitorId = visitorId;
    this.recordProgress = recordProgress;
    this.queue = [...queue];
    this.deferred = [];
    this.answersSinceDefer = 0;
  }

  /**
   * Implements: UC-08, REQ-010-AC1
   */
  nextCard() {
    if (this.queue.length === 0) {
      return null;
    }
    return this.queue[0];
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
    }

    if (this.deferred.length > 0 && this.answersSinceDefer >= DEFER_DISTANCE) {
      const deferredCardId = this.deferred.shift();
      this.queue.push(deferredCardId);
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
    return this.queue.length === 0;
  }

  /**
   * Implements: UC-07, REQ-006-AC2
   */
  hasDueCards() {
    return this.queue.length > 0;
  }
}
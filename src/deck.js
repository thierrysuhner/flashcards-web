/**
 * Implements: UC-01, UC-05, UC-06
 */
export class Deck {
  constructor(id = null, name = null, ownerVisitorId = null, createdAt = null, cardCount = 0, dueCount = 0) {
    this.id = id;
    this.name = name;
    this.ownerVisitorId = ownerVisitorId;
    this.createdAt = createdAt;
    this.cardCount = cardCount;
    this.dueCount = dueCount;
  }

  /**
   * Implements: UC-03, UC-04, UC-05, REQ-003-AC2, REQ-004-AC2
   */
  isOwnedBy(visitorId) {
    return this.ownerVisitorId !== null
      && this.ownerVisitorId !== undefined
      && this.ownerVisitorId === visitorId;
  }
}
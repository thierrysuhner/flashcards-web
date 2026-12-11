/**
 * Implements: UC-02, UC-03, UC-04, UC-07, UC-08
 */
export class Card {
  constructor(id = null, deckId = null, front = null, back = null, note = null) {
    this.id = id;
    this.deckId = deckId;
    this.front = front;
    this.back = back;
    this.note = note;
  }

  /**
   * Implements: UC-02, UC-08, REQ-002-AC3, REQ-007-AC2
   */
  hasNote() {
    return this.note !== null && this.note !== undefined && this.note !== '';
  }
}
function toDateString(date) {
  const value = date instanceof Date ? date : new Date(date);
  const month = String(value.getMonth() + 1).padStart(2, '0');
  const day = String(value.getDate()).padStart(2, '0');
  return `${value.getFullYear()}-${month}-${day}`;
}

/**
 * Implements: UC-06, UC-07, UC-08, UC-09
 */
export class ReviewProgress {
  constructor(visitorId = null, cardId = null, level = 0, dueDate = null) {
    this.visitorId = visitorId;
    this.cardId = cardId;
    this.level = level;
    this.dueDate = dueDate;
  }

  /**
   * Implements: UC-07, UC-06, REQ-006-AC1, REQ-005-AC3, REQ-005-AC4
   */
  isDue(today) {
    if (this.dueDate === null || this.dueDate === undefined) {
      return true;
    }
    return this.dueDate <= toDateString(today);
  }
}
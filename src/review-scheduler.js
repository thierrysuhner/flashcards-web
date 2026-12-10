import { ReviewProgress } from './review-progress.js';

function toDateString(date) {
  const value = date instanceof Date ? date : new Date(date);
  const month = String(value.getMonth() + 1).padStart(2, '0');
  const day = String(value.getDate()).padStart(2, '0');
  return `${value.getFullYear()}-${month}-${day}`;
}

/**
 * Implements: UC-08
 */
export class ReviewScheduler {
  constructor(intervals = [1, 3, 7, 21], maxLevel = 4) {
    this.intervals = intervals;
    this.maxLevel = maxLevel;
  }

  /**
   * Implements: UC-08, UC-07, SC-08, REQ-008-AC1, REQ-008-AC2, REQ-008-AC3, REQ-009-AC1, REQ-009-AC3, REQ-017-AC2
   */
  scheduleNext(currentLevel, knewIt, today) {
    const level = Math.max(0, Math.min(Number(currentLevel ?? 0), this.maxLevel));

    let newLevel;
    let days;
    if (knewIt) {
      newLevel = Math.min(level + 1, this.maxLevel);
      days = this.intervals[newLevel - 1];
    } else {
      newLevel = 0;
      days = 1;
    }

    const dueDate = new Date(today instanceof Date ? today.getTime() : new Date(today).getTime());
    dueDate.setDate(dueDate.getDate() + days);

    return new ReviewProgress(null, null, newLevel, toDateString(dueDate));
  }
}
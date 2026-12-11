import { ReviewProgress } from './review-progress.js';

function toDateString(date) {
  const value = date instanceof Date ? date : new Date(date);
  const month = String(value.getMonth() + 1).padStart(2, '0');
  const day = String(value.getDate()).padStart(2, '0');
  return `${value.getFullYear()}-${month}-${day}`;
}

/**
 * Implements: UC-06, UC-07, UC-08, UC-09
 */
export class ProgressRepository {
  constructor(database) {
    this.database = database;
  }

  /**
   * Implements: UC-07, UC-09, SC-07, REQ-006-AC1, REQ-017-AC1, REQ-012-AC1, REQ-012-AC2
   */
  findDueCardIds(deckId, visitorId, today) {
    const rows = this.database.all(
      `SELECT cards.id AS id
         FROM cards
         LEFT JOIN progress ON progress.cardId = cards.id AND progress.visitorId = ?
        WHERE cards.deckId = ?
          AND (progress.visitorId IS NULL OR progress.dueDate <= ?)
        ORDER BY cards.rowid`,
      [visitorId, deckId, toDateString(today)],
    );
    return rows.map((row) => row.id);
  }

  /**
   * Implements: UC-06, UC-09, UC-07, REQ-005-AC3, REQ-005-AC4, REQ-012-AC2, REQ-017-AC1
   */
  countDueByDeck(visitorId, today) {
    const rows = this.database.all(
      `SELECT cards.deckId AS deckId, COUNT(cards.id) AS dueCount
         FROM cards
         LEFT JOIN progress ON progress.cardId = cards.id AND progress.visitorId = ?
        WHERE progress.visitorId IS NULL OR progress.dueDate <= ?
        GROUP BY cards.deckId`,
      [visitorId, toDateString(today)],
    );
    const counts = new Map();
    for (const row of rows) {
      counts.set(row.deckId, Number(row.dueCount ?? 0));
    }
    return counts;
  }

  /**
   * Implements: UC-08, UC-09, SC-08, REQ-012-AC1, REQ-012-AC2
   */
  findByVisitorAndCard(visitorId, cardId) {
    const row = this.database.get(
      'SELECT visitorId, cardId, level, dueDate FROM progress WHERE visitorId = ? AND cardId = ?',
      [visitorId, cardId],
    );
    if (!row) {
      return null;
    }
    return new ReviewProgress(row.visitorId, row.cardId, Number(row.level), row.dueDate);
  }

  /**
   * Implements: UC-08, UC-07, UC-06, SC-08, REQ-008-AC1, REQ-009-AC1, REQ-018-AC1, REQ-018-AC2, REQ-015-AC2
   */
  save(progress) {
    const dueDate = progress.dueDate instanceof Date
      ? toDateString(progress.dueDate)
      : progress.dueDate;
    this.database.run(
      `INSERT INTO progress (visitorId, cardId, level, dueDate)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(visitorId, cardId)
       DO UPDATE SET level = excluded.level, dueDate = excluded.dueDate`,
      [progress.visitorId, progress.cardId, progress.level, dueDate],
    );
  }

  /**
   * Implements: UC-04, UC-03, SC-04, REQ-013-AC2
   */
  deleteByCard(cardId) {
    this.database.run('DELETE FROM progress WHERE cardId = ?', [cardId]);
  }

  /**
   * Implements: UC-05, SC-05, REQ-004-AC1
   */
  deleteByDeck(deckId) {
    this.database.run(
      'DELETE FROM progress WHERE cardId IN (SELECT id FROM cards WHERE deckId = ?)',
      [deckId],
    );
  }
}
import { VisitorRecord } from './visitor-record.js';

/**
 * Implements: UC-09
 */
export class VisitorRepository {
  constructor(database) {
    this.database = database;
  }

  /**
   * Implements: UC-09, REQ-011-AC2
   */
  findById(id) {
    const row = this.database.get(
      'SELECT id, createdAt FROM visitors WHERE id = ?',
      [id],
    );
    if (!row) {
      return null;
    }
    return new VisitorRecord(row.id, row.createdAt);
  }

  /**
   * Implements: UC-09, REQ-011-AC1
   */
  insert(id) {
    this.database.run(
      'INSERT OR IGNORE INTO visitors (id, createdAt) VALUES (?, ?)',
      [id, new Date().toISOString()],
    );
  }
}
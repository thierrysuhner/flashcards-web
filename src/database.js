import BetterSqlite3 from 'better-sqlite3';

/**
 * Implements: UC-06
 * Thin synchronous wrapper around the better-sqlite3 driver.
 */
export class Database {
  constructor(filePath = null) {
    this.filePath = filePath;
    this.connection = null;
  }

  /**
   * Implements: UC-06, REQ-014-AC2
   * Opens (or creates) the SQLite file and enables foreign keys.
   */
  open(filePath) {
    if (filePath) {
      this.filePath = filePath;
    }
    this.connection = new BetterSqlite3(this.filePath);
    this.connection.pragma('foreign_keys = ON');
  }

  /**
   * Implements: UC-06, REQ-014-AC2
   * Creates the tables and indexes if they do not exist.
   */
  migrate() {
    this.connection.exec(`
      CREATE TABLE IF NOT EXISTS visitors (
        id TEXT PRIMARY KEY,
        createdAt TEXT
      );
      CREATE TABLE IF NOT EXISTS decks (
        id TEXT PRIMARY KEY,
        name TEXT,
        ownerVisitorId TEXT,
        createdAt TEXT
      );
      CREATE TABLE IF NOT EXISTS cards (
        id TEXT PRIMARY KEY,
        deckId TEXT REFERENCES decks(id) ON DELETE CASCADE,
        front TEXT,
        back TEXT,
        note TEXT
      );
      CREATE TABLE IF NOT EXISTS progress (
        visitorId TEXT,
        cardId TEXT REFERENCES cards(id) ON DELETE CASCADE,
        level INT,
        dueDate TEXT,
        PRIMARY KEY (visitorId, cardId)
      );
      CREATE INDEX IF NOT EXISTS idx_cards_deckId ON cards(deckId);
      CREATE INDEX IF NOT EXISTS idx_decks_createdAt ON decks(createdAt);
      CREATE INDEX IF NOT EXISTS idx_progress_dueDate ON progress(dueDate);
    `);
  }

  /**
   * Implements: UC-06, REQ-014-AC2
   * Executes a write statement with bound parameters.
   */
  run(sql, params = []) {
    return this.connection.prepare(sql).run(...params);
  }

  /**
   * Implements: UC-06, REQ-014-AC2
   * Returns the first row or null.
   */
  get(sql, params = []) {
    const row = this.connection.prepare(sql).get(...params);
    return row === undefined ? null : row;
  }

  /**
   * Implements: UC-06, REQ-014-AC2
   * Returns all rows.
   */
  all(sql, params = []) {
    return this.connection.prepare(sql).all(...params);
  }

  /**
   * Implements: UC-03, UC-04, UC-05, REQ-013-AC2, REQ-004-AC1
   * Commits when work returns, rolls back and rethrows when work throws.
   */
  transaction(work) {
    const wrapped = this.connection.transaction(work);
    wrapped();
  }
}
import { createRequire } from 'node:module';

const RUNTIME_MESSAGE = 'node:sqlite requires Node.js >= 22.5; on Node 22.x start with --experimental-sqlite';

/**
 * Implements: UC-06
 * Raised when the running Node.js runtime cannot provide the built-in node:sqlite module.
 */
export class RuntimeError extends Error {
  constructor(message = RUNTIME_MESSAGE) {
    super(message);
    this.name = 'RuntimeError';
  }
}

/**
 * Implements: UC-06
 * Thin synchronous wrapper around Node's built-in node:sqlite driver.
 * The module is loaded dynamically inside open(), never at load time.
 */
export class Database {
  constructor(filePath = null) {
    this.filePath = filePath;
    this.connection = null;
    this.minNodeVersion = '22.5';
  }

  /**
   * Implements: UC-06, REQ-014-AC2
   * Inspects the runtime only; touches no file and loads no module.
   */
  checkRuntime() {
    const version = String(process.version ?? '').replace(/^v/, '');
    const [majorPart, minorPart] = version.split('.');
    const major = Number.parseInt(majorPart, 10);
    const minor = Number.parseInt(minorPart, 10);

    if (Number.isFinite(major) && major >= 23) {
      return;
    }

    if (major === 22 && Number.isFinite(minor) && minor >= 5) {
      const execArgs = Array.isArray(process.execArgv) ? process.execArgv : [];
      const nodeOptions = process.env.NODE_OPTIONS ?? '';
      const hasFlag = execArgs.some((argument) => argument === '--experimental-sqlite'
        || argument.startsWith('--experimental-sqlite='))
        || nodeOptions.includes('--experimental-sqlite');
      if (hasFlag || minor >= 13) {
        return;
      }
    }

    throw new RuntimeError(RUNTIME_MESSAGE);
  }

  /**
   * Implements: UC-06, UC-01, REQ-014-AC2, REQ-001-AC1
   * Loads node:sqlite dynamically after the runtime check and opens the database file.
   */
  open(filePath) {
    if (filePath) {
      this.filePath = filePath;
    }

    this.checkRuntime();

    let sqlite;
    try {
      const require = createRequire(import.meta.url);
      sqlite = require('node:sqlite');
    } catch (error) {
      throw new RuntimeError(RUNTIME_MESSAGE);
    }

    const DatabaseSync = sqlite?.DatabaseSync;
    if (typeof DatabaseSync !== 'function') {
      throw new RuntimeError(RUNTIME_MESSAGE);
    }

    this.connection = new DatabaseSync(this.filePath);
    this.connection.exec('PRAGMA foreign_keys = ON');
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
   * Implements: UC-01, UC-06, SC-01, REQ-014-AC2, REQ-001-AC1
   * Executes a write statement with bound parameters.
   */
  run(sql, params = []) {
    return this.connection.prepare(sql).run(...params);
  }

  /**
   * Implements: UC-01, UC-06, SC-01, REQ-014-AC2, REQ-001-AC1
   * Returns the first row or null.
   */
  get(sql, params = []) {
    const row = this.connection.prepare(sql).get(...params);
    return row === undefined ? null : row;
  }

  /**
   * Implements: UC-06, SC-06, REQ-014-AC2
   * Returns all rows.
   */
  all(sql, params = []) {
    return this.connection.prepare(sql).all(...params);
  }

  /**
   * Implements: UC-03, UC-04, UC-05, REQ-013-AC2, REQ-004-AC1
   * Runs several statements atomically; rolls back and rethrows when work throws.
   */
  transaction(work) {
    this.connection.exec('BEGIN');
    try {
      work();
      this.connection.exec('COMMIT');
    } catch (error) {
      try {
        this.connection.exec('ROLLBACK');
      } catch (rollbackError) {
        // keep the original error of work
      }
      throw error;
    }
  }
}

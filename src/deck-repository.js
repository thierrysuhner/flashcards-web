import { Deck } from './deck.js';

function toDeck(row) {
  return new Deck(
    row.id,
    row.name,
    row.ownerVisitorId,
    row.createdAt,
    Number(row.cardCount ?? 0),
  );
}

/**
 * Implements: UC-01, UC-05, UC-06
 */
export class DeckRepository {
  constructor(database) {
    this.database = database;
  }

  /**
   * Implements: UC-01, SC-01, REQ-001-AC1
   */
  insert(deck) {
    const database = this.database;
    database.run(
      'INSERT INTO decks (id, name, ownerVisitorId, createdAt) VALUES (?, ?, ?, ?)',
      [deck.id, deck.name, deck.ownerVisitorId, deck.createdAt],
    );
    database.get(
      'SELECT id, name, ownerVisitorId, createdAt FROM decks WHERE id = ?',
      [deck.id],
    );
  }

  /**
   * Implements: UC-06, UC-01, UC-07, SC-06, REQ-005-AC1, REQ-001-AC2, REQ-015-AC1
   */
  findAllWithCardCount() {
    const database = this.database;
    const rows = database.all(
      `SELECT decks.id AS id,
              decks.name AS name,
              decks.ownerVisitorId AS ownerVisitorId,
              decks.createdAt AS createdAt,
              COUNT(cards.id) AS cardCount
         FROM decks
         LEFT JOIN cards ON cards.deckId = decks.id
        GROUP BY decks.id
        ORDER BY decks.createdAt DESC`,
      [],
    );
    return rows.map(toDeck);
  }

  /**
   * Implements: UC-05, UC-06, SC-05, REQ-005-AC2
   */
  findById(deckId) {
    const row = this.database.get(
      `SELECT decks.id AS id,
              decks.name AS name,
              decks.ownerVisitorId AS ownerVisitorId,
              decks.createdAt AS createdAt,
              COUNT(cards.id) AS cardCount
         FROM decks
         LEFT JOIN cards ON cards.deckId = decks.id
        WHERE decks.id = ?
        GROUP BY decks.id`,
      [deckId],
    );
    if (!row) {
      return null;
    }
    return toDeck(row);
  }

  /**
   * Implements: UC-05, SC-05, REQ-004-AC1
   */
  delete(deckId) {
    this.database.run('DELETE FROM decks WHERE id = ?', [deckId]);
  }
}
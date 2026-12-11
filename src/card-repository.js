import { Card } from './card.js';

function toCard(row) {
  return new Card(row.id, row.deckId, row.front, row.back, row.note ?? null);
}

/**
 * Implements: UC-02, UC-03, UC-04, UC-07
 */
export class CardRepository {
  constructor(database) {
    this.database = database;
  }

  /**
   * Implements: UC-02, UC-01, SC-02, REQ-002-AC1, REQ-016-AC3
   */
  insert(card) {
    this.database.run(
      'INSERT INTO cards (id, deckId, front, back, note) VALUES (?, ?, ?, ?, ?)',
      [card.id, card.deckId, card.front, card.back, card.note ?? null],
    );
  }

  /**
   * Implements: UC-03, UC-04, UC-07, UC-08, SC-03, SC-04, SC-07, SC-08, SC-09, REQ-003-AC1, REQ-007-AC1
   */
  findById(cardId) {
    const row = this.database.get(
      'SELECT id, deckId, front, back, note FROM cards WHERE id = ?',
      [cardId],
    );
    if (!row) {
      return null;
    }
    return toCard(row);
  }

  /**
   * Implements: UC-02, REQ-002-AC1
   */
  findByDeck(deckId) {
    const rows = this.database.all(
      'SELECT id, deckId, front, back, note FROM cards WHERE deckId = ? ORDER BY rowid',
      [deckId],
    );
    return rows.map(toCard);
  }

  /**
   * Implements: UC-07, SC-09, REQ-006-AC2, REQ-018-AC1
   */
  findIdsByDeck(deckId) {
    const rows = this.database.all(
      'SELECT id FROM cards WHERE deckId = ? ORDER BY rowid',
      [deckId],
    );
    return rows.map((row) => row.id);
  }

  /**
   * Implements: UC-03, UC-04, SC-03, REQ-003-AC1, REQ-013-AC1
   */
  updateTexts(cardId, front, back, note) {
    this.database.run(
      'UPDATE cards SET front = ?, back = ?, note = ? WHERE id = ?',
      [front, back, note ?? null, cardId],
    );
  }

  /**
   * Implements: UC-04, UC-03, SC-04, REQ-013-AC2
   */
  delete(cardId) {
    this.database.run('DELETE FROM cards WHERE id = ?', [cardId]);
  }

  /**
   * Implements: UC-05, SC-05, REQ-004-AC1
   */
  deleteByDeck(deckId) {
    this.database.run('DELETE FROM cards WHERE deckId = ?', [deckId]);
  }
}
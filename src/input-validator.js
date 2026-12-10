/**
 * Implements: UC-01, UC-02
 * Raised when user input does not satisfy the validation rules.
 */
export class ValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ValidationError';
  }
}

/**
 * Implements: UC-01, UC-02
 */
export class InputValidator {
  constructor(maxDeckNameLength = 80, maxCardTextLength = 200, maxNoteLength = 500) {
    this.maxDeckNameLength = maxDeckNameLength;
    this.maxCardTextLength = maxCardTextLength;
    this.maxNoteLength = maxNoteLength;
  }

  /**
   * Implements: UC-01, UC-02, SC-01, REQ-016-AC1
   */
  validateDeckName(name) {
    const trimmed = String(name ?? '').trim();
    if (trimmed.length === 0) {
      throw new ValidationError('Name is required');
    }
    if (trimmed.length > this.maxDeckNameLength) {
      throw new ValidationError(`Name must be at most ${this.maxDeckNameLength} characters`);
    }
    return trimmed;
  }

  /**
   * Implements: UC-02, UC-03, UC-01, SC-02, SC-03, REQ-002-AC2, REQ-016-AC2, REQ-016-AC3, REQ-016-AC4
   */
  validateCardInput(front, back, note) {
    const trimmedFront = String(front ?? '').trim();
    const trimmedBack = String(back ?? '').trim();
    const trimmedNote = String(note ?? '').trim();

    if (trimmedFront.length === 0 || trimmedBack.length === 0) {
      throw new ValidationError('Front and back are required');
    }
    if (trimmedFront.length > this.maxCardTextLength || trimmedBack.length > this.maxCardTextLength) {
      throw new ValidationError(`Front and back must be at most ${this.maxCardTextLength} characters`);
    }
    if (trimmedNote.length > this.maxNoteLength) {
      throw new ValidationError(`Note must be at most ${this.maxNoteLength} characters`);
    }

    return {
      front: trimmedFront,
      back: trimmedBack,
      note: trimmedNote.length === 0 ? null : trimmedNote,
    };
  }
}
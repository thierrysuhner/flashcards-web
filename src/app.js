import express from 'express';
import cookieParser from 'cookie-parser';

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[character]));
}

/**
 * Implements: UC-06
 */
export class App {
  #database;
  #homeController;
  #deckController;
  #cardController;
  #studyController;

  constructor({ database, homeController, deckController, cardController, studyController }) {
    this.#database = database;
    this.#homeController = homeController;
    this.#deckController = deckController;
    this.#cardController = cardController;
    this.#studyController = studyController;
  }

  /**
   * Implements: UC-06, REQ-014-AC1
   */
  createApp() {
    const app = express();
    app.use(express.urlencoded({ extended: false }));
    app.use(cookieParser());

    const handle = (action) => (request, response, next) => {
      try {
        action(request, response);
      } catch (error) {
        next(error);
      }
    };

    app.get('/', handle((request, response) => this.#homeController.showHome(request, response)));
    app.post('/decks', handle((request, response) => this.#deckController.createDeck(request, response)));
    app.get('/decks/:id', handle((request, response) => this.#deckController.showDeck(request, response)));
    app.post('/decks/:id/delete', handle((request, response) => this.#deckController.deleteDeck(request, response)));

    app.get('/decks/:id/edit', handle((request, response) => this.#cardController.showEditPage(request, response)));
    app.post('/decks/:id/cards', handle((request, response) => this.#cardController.addCard(request, response)));
    app.post('/cards/:cardId/edit', handle((request, response) => this.#cardController.updateCard(request, response)));
    app.post('/cards/:cardId/delete', handle((request, response) => this.#cardController.deleteCard(request, response)));

    app.post('/decks/:id/study', handle((request, response) => this.#studyController.startSession(request, response)));
    app.post('/decks/:id/study-all', handle((request, response) => this.#studyController.startAllCards(request, response)));
    app.get('/decks/:id/study/flip', handle((request, response) => this.#studyController.flipCard(request, response)));
    app.post('/decks/:id/study/answer', handle((request, response) => this.#studyController.answerCard(request, response)));
    app.get('/decks/:id/study', handle((request, response) => this.#studyController.showCard(request, response)));

    app.use((error, request, response, next) => { // eslint-disable-line no-unused-vars
      const body = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><title>Server error</title></head>
<body><h1>500</h1><p>${escapeHtml(error?.message ?? 'Unexpected error')}</p><p><a href="/">Back to all decks</a></p></body>
</html>`;
      response.status(500).send(body);
    });

    return app;
  }

  /**
   * Implements: UC-06, REQ-014-AC2
   */
  start(port) {
    try {
      this.#database.checkRuntime();
      this.#database.open(this.#database.filePath);
      this.#database.migrate();
    } catch (error) {
      console.error(error?.message ?? `Could not open the database file ${this.#database.filePath}`);
      process.exit(1);
    }

    const app = this.createApp();
    app.listen(port, () => {
      console.log(`Listening on http://localhost:${port}`);
    });
  }
}
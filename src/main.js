import { fileURLToPath } from 'node:url';

import { App } from './app.js';
import { Database } from './database.js';
import { VisitorRepository } from './visitor-repository.js';
import { DeckRepository } from './deck-repository.js';
import { CardRepository } from './card-repository.js';
import { ProgressRepository } from './progress-repository.js';
import { InputValidator } from './input-validator.js';
import { ReviewScheduler } from './review-scheduler.js';
import { DeckService } from './deck-service.js';
import { CardService } from './card-service.js';
import { StudySessionService } from './study-session-service.js';
import { VisitorSessionMiddleware } from './visitor-session-middleware.js';
import { HomeController } from './home-controller.js';
import { DeckController } from './deck-controller.js';
import { CardController } from './card-controller.js';
import { StudyController } from './study-controller.js';

export function buildApp(databaseFile = process.env.DATABASE_FILE || 'flashcards.db') {
  const database = new Database(databaseFile);

  const visitorRepository = new VisitorRepository(database);
  const deckRepository = new DeckRepository(database);
  const cardRepository = new CardRepository(database);
  const progressRepository = new ProgressRepository(database);

  const inputValidator = new InputValidator();
  const reviewScheduler = new ReviewScheduler();

  const deckService = new DeckService(deckRepository, cardRepository, progressRepository, inputValidator, database);
  const cardService = new CardService(cardRepository, deckService, progressRepository, inputValidator, database);
  const studySessionService = new StudySessionService(progressRepository, cardRepository, reviewScheduler, deckRepository);

  const visitorSessionMiddleware = new VisitorSessionMiddleware(visitorRepository);

  const homeController = new HomeController(visitorSessionMiddleware, deckService);
  const deckController = new DeckController(visitorSessionMiddleware, deckService);
  const cardController = new CardController(visitorSessionMiddleware, deckService, cardService, cardRepository);
  const studyController = new StudyController(visitorSessionMiddleware, deckService, studySessionService, cardService);

  const application = new App({
    database,
    homeController,
    deckController,
    cardController,
    studyController,
  });

  database.checkRuntime();
  database.open(databaseFile);
  database.migrate();

  return application.createApp();
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 3000);
  const app = buildApp();
  app.listen(port, () => {
    console.log(`Listening on http://localhost:${port}`);
  });
}
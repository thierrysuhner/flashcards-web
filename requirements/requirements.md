# Requirements: flashcards-web

> A flashcard website for our language class. The teacher and the students can add decks of cards (a word on the front, the translation on the back). Anyone who opens the site can study a deck in the browser: the site shows a card, you flip it and say whether you knew it, and cards you didn't know come back sooner. There are no accounts, but every visitor must keep their own progress, so two students on different computers don't see each other's results. Please build it with Node.js and Express in plain JavaScript, with pages rendered on the server and an SQLite database.

## Open questions

- **Q-001** (open): There are no accounts, but every visitor must keep their own progress. How should the site recognise a returning visitor so it finds their progress again?
- **Q-002** (open): Who is allowed to edit or delete a deck and its cards after it has been created?
- **Q-003** (open): How exactly should the review schedule work when a student answers 'knew it' or 'didn't know it'?
- **Q-004** (open): Besides the word (front) and the translation (back), should a card hold anything else?
- **Q-005** (open): How large does this need to be: how many decks and cards, and how many students using the site at the same time?

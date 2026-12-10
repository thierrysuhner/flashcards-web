# Requirements: flashcards-web

> A flashcard website for our language class. The teacher and the students can add decks of cards (a word on the front, the translation on the back). Anyone who opens the site can study a deck in the browser: the site shows a card, you flip it and say whether you knew it, and cards you didn't know come back sooner. There are no accounts, but every visitor must keep their own progress, so two students on different computers don't see each other's results. Please build it with Node.js and Express in plain JavaScript, with pages rendered on the server and an SQLite database.

## Open questions

- **Q-001** (answered): There are no accounts, but every visitor must keep their own progress. How should the site recognise a returning visitor so it finds their progress again? → The server sets a random visitor ID cookie; progress is stored in SQLite under that ID, so it survives as long as the cookie is kept.
- **Q-002** (answered): Who is allowed to edit or delete a deck and its cards after it has been created? → Only the visitor who created the deck (recognised by their visitor ID) can edit or delete it; everyone else can only study it.
- **Q-003** (answered): How exactly should the review schedule work when a student answers 'knew it' or 'didn't know it'? → Every card has a level: 'knew' moves it to the next level with reviews after 1, 3, 7 and 21 days; 'didn't know' drops it back to level 0 and it is asked again later in the same session.
- **Q-004** (answered): Besides the word (front) and the translation (back), should a card hold anything else? → An optional example sentence or note, shown after the card is flipped.
- **Q-005** (answered): How large does this need to be: how many decks and cards, and how many students using the site at the same time? → One class: about 10 decks of up to 300 cards each, up to 30 students at the same time, pages responding in under 1 second.
- **Q-006** (answered): How should a visitor find and open a deck on the site? → The home page lists all decks, newest first, with name and card count; clicking one opens it.
- **Q-007** (answered): Which cards should a study session put in front of the student? → Only cards that are due for review now; if none is due, the page says so and offers to study all cards anyway.
- **Q-008** (answered): Within one study session, when does a card answered 'didn't know it' come back, and when does the session end? → It comes back after a fixed number of other cards (e.g. 5), and the session continues until every card has been answered 'knew it'.
- **Q-009** (answered): What happens to students' progress when the deck owner edits or deletes a card? → Progress is kept when only the text changes; deleting a card deletes its progress.
- **Q-010** (answered): Should the owner of a deck (e.g. the teacher) see how students are doing on it? → No; progress is visible only to the visitor who made it.

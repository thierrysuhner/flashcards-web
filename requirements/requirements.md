# Requirements: flashcards-web

> A flashcard website for our language class. The teacher and the students can add decks of cards (a word on the front, the translation on the back). Anyone who opens the site can study a deck in the browser: the site shows a card, you flip it and say whether you knew it, and cards you didn't know come back sooner. There are no accounts, but every visitor must keep their own progress, so two students on different computers don't see each other's results. Please build it with Node.js and Express in plain JavaScript, with pages rendered on the server and an SQLite database.

## REQ-001 — Create a deck

*functional, must*

The system shall let any visitor create a deck by giving it a name.

**Acceptance criteria**

- **REQ-001-AC1**: Given a visitor on the home page, when they submit a new deck name, then the deck is created and stored in the database.
- **REQ-001-AC2**: Given a visitor created a deck, when they open the home page, then the new deck appears at the top of the deck list.

## REQ-002 — Add cards to a deck

*functional, must*

The system shall let the owner of a deck add cards to it, each with a required front word, a required back translation and an optional example sentence or note.

**Acceptance criteria**

- **REQ-002-AC1**: Given the deck owner on the deck's edit page, when they submit a front word, a back translation and no note, then the card is saved and counts towards the deck's card count.
- **REQ-002-AC2**: Given the deck owner submits a card with an empty front or back, when they submit the form, then the card is not saved and an error is shown.
- **REQ-002-AC3**: Given a card with an example note, when a student flips it during study, then the note is shown together with the translation.

## REQ-003 — Edit and delete cards

*functional, must*

The system shall let the deck owner edit or delete any card of their deck, and no other visitor may do so.

**Acceptance criteria**

- **REQ-003-AC1**: Given the deck owner, when they change a card's word or translation, then the new text is shown on the next study of that card.
- **REQ-003-AC2**: Given a visitor who is not the deck owner, when they request the deck's edit page, then they are refused and no card is changed.

## REQ-004 — Delete a deck

*functional, must*

The system shall let the deck owner delete their deck together with all its cards, and no other visitor may do so.

**Acceptance criteria**

- **REQ-004-AC1**: Given the deck owner, when they delete their deck, then the deck and its cards no longer appear on the home page.
- **REQ-004-AC2**: Given a visitor who is not the deck owner, when they request deletion of a deck, then the deck is not deleted.

## REQ-005 — Home page deck list

*functional, must*

The system shall show on the home page a list of all decks, newest first, each with its name, its card count and the number of its cards due today for the requesting visitor, from which a deck can be opened.

**Acceptance criteria**

- **REQ-005-AC1**: Given several decks exist, when a visitor opens the home page, then every deck is listed with its name and card count, newest first.
- **REQ-005-AC2**: Given the home page list, when a visitor clicks a deck, then that deck's page opens.
- **REQ-005-AC3**: Given a deck whose cards include some that are due today for the requesting visitor (a never-studied card counts as due), when the visitor opens the home page, then that deck is listed with the number of its cards due today for that visitor only, e.g. "3 due"; cards due for other visitors are not counted.
- **REQ-005-AC4**: Given a deck with no card due today for the requesting visitor, when the visitor opens the home page, then that deck is listed with the text "nothing due"; cards due today for other visitors do not change this text for the requesting visitor.

## REQ-006 — Study session card selection

*functional, must*

The system shall offer a study session containing only the cards of the deck that are due for review now, and if no card is due it shall say so and offer to study all cards of the deck anyway.

**Acceptance criteria**

- **REQ-006-AC1**: Given a deck with some cards due and some not due, when a visitor starts studying it, then only the due cards are presented.
- **REQ-006-AC2**: Given a deck with no card due, when a visitor starts studying it, then a message says no card is due today and an option to study all cards anyway is offered.

## REQ-007 — Flip a card and answer

*functional, must*

The system shall show a study card's front first, reveal its back and optional note when flipped, and then let the student answer 'knew it' or 'didn't know it'.

**Acceptance criteria**

- **REQ-007-AC1**: Given a card is presented, when it has not been flipped, then only the front word is visible.
- **REQ-007-AC2**: Given a card is flipped, when the back is revealed, then the translation, the optional note if present, and the two answer buttons are shown.

## REQ-008 — Review schedule on 'knew it'

*functional, must*

The system shall keep a review level per card and visitor, and answering 'knew it' shall move the card to the next level with the next review due after 1, 3, 7 and 21 days respectively.

**Acceptance criteria**

- **REQ-008-AC1**: Given a card at level 0 answered 'knew it', when the answer is saved, then its level becomes 1 and it is due again 1 day later.
- **REQ-008-AC2**: Given a card at level 2 answered 'knew it', when the answer is saved, then its level becomes 3 and it is due again 7 days later.
- **REQ-008-AC3**: Given a card at the last review level, which is due every 21 days, when it is answered 'knew it', then it stays at that last level and is due again 21 days later.

## REQ-009 — Review schedule on 'didn't know it'

*functional, must*

The system shall drop a card answered 'didn't know it' back to level 0 and present it again later in the same session after a fixed number of other cards (5).

**Acceptance criteria**

- **REQ-009-AC1**: Given a card at level 3 answered 'didn't know it', when the answer is saved, then its level becomes 0.
- **REQ-009-AC2**: Given a card answered 'didn't know it' in a session, when 5 other cards have been answered, then that card is presented again in the same session.
- **REQ-009-AC3**: Given a card answered 'didn't know it' so that it is at level 0, when the study session ends, then the card is due again the next day.

## REQ-010 — Session end condition

*functional, must*

The system shall continue a study session until every card in it has been answered 'knew it'.

**Acceptance criteria**

- **REQ-010-AC1**: Given a session in which one card is still unanswered 'knew it', when the student answers the other cards, then that card is still presented and the session does not end.
- **REQ-010-AC2**: Given every card of the session has been answered 'knew it', when the last answer is saved, then the session ends with a completion message.

## REQ-011 — Visitor identification by cookie

*functional, must*

The system shall set a random visitor ID cookie in the browser and store all progress in the SQLite database under that visitor ID, so a returning visitor's progress is found again.

**Acceptance criteria**

- **REQ-011-AC1**: Given a first-time visitor, when they open the site, then the server sets a random visitor ID cookie and creates the matching progress record.
- **REQ-011-AC2**: Given a visitor with an existing cookie who studied a deck, when they return in the same browser, then their previously recorded progress is used.

## REQ-012 — Progress isolation between visitors

*functional, must*

The system shall store and show each visitor's progress separately, so a visitor only ever sees their own progress and no one sees another visitor's results.

**Acceptance criteria**

- **REQ-012-AC1**: Given two visitors with different visitor ID cookies studying the same deck, when each answers cards, then each sees only their own levels and due dates.
- **REQ-012-AC2**: Given any page of the site, when it shows progress, then it shows only the progress belonging to the requesting visitor's ID.

## REQ-013 — Progress when cards are edited or deleted

*functional, must*

The system shall keep a visitor's progress on a card when only its text changes, and delete that card's progress for all visitors when the card is deleted.

**Acceptance criteria**

- **REQ-013-AC1**: Given a visitor studied a card, when the deck owner changes the card's word or translation, then the visitor's level and due date for that card are unchanged.
- **REQ-013-AC2**: Given a card has progress for several visitors, when the deck owner deletes the card, then the progress records of that card are deleted too.

## REQ-014 — Technology stack

*non-functional, must*

The system shall be built with Node.js and Express in plain JavaScript, shall render its pages on the server, and shall store its data in an SQLite database.

**Acceptance criteria**

- **REQ-014-AC1**: Given the running application, when a page is requested, then the HTML is generated on the server and no client-side framework is required.
- **REQ-014-AC2**: Given the application is started, when it stores decks, cards or progress, then the data is written to an SQLite database file.

## REQ-015 — Capacity and response time

*non-functional, must*

The system shall support one class of about 10 decks with up to 300 cards each and up to 30 students studying at the same time, with pages responding in under 1 second.

**Acceptance criteria**

- **REQ-015-AC1**: Given 10 decks of 300 cards each in the database, when a visitor opens the home page and a deck page, then each page is served in under 1 second.
- **REQ-015-AC2**: Given 30 students studying different decks at the same time, when each answers a card, then every answer is saved and the response arrives in under 1 second.

## REQ-016 — Input length limits and required fields

*functional, must*

The system shall validate deck names (required, at most 80 characters), card front and back texts (required, at most 200 characters each) and card notes (optional, at most 500 characters) and reject input that breaks these limits.

**Acceptance criteria**

- **REQ-016-AC1**: Given a visitor submits a deck name of 81 characters, when the form is submitted, then the deck is not created and an error is shown.
- **REQ-016-AC2**: Given the deck owner submits a card whose front or back text is empty or longer than 200 characters, when they submit the form, then the card is not saved and an error is shown.
- **REQ-016-AC3**: Given the deck owner submits a card with a front and back of exactly 200 characters and no note, when they submit the form, then the card is saved.
- **REQ-016-AC4**: Given the deck owner enters a note of more than 500 characters, when they submit the form, then the card is not saved and an error is shown.

## REQ-017 — Never-studied cards are due immediately

*functional, must*

The system shall treat a card the visitor has never studied as due now, so it is part of the visitor's first study session of that deck.

**Acceptance criteria**

- **REQ-017-AC1**: Given a deck with newly added cards and no progress of the visitor for them, when the visitor starts a study session of that deck, then all of those new cards are presented as due.
- **REQ-017-AC2**: Given a card that was never studied by the visitor and is answered 'knew it' in that first session, when the answer is saved, then its level is 1 and it is due 1 day later.

## REQ-018 — 'Study all cards anyway' does not change the schedule

*functional, must*

The system shall not record any level or due date change when the visitor studies a deck through the 'study all cards anyway' option offered when no card is due.

**Acceptance criteria**

- **REQ-018-AC1**: Given no card of a deck is due and the visitor chooses to study all cards anyway, when they answer cards, then no card's level or due date is changed.
- **REQ-018-AC2**: Given the visitor answered cards in 'study all cards anyway' mode, when they open the deck again, then every stored level and due date of that visitor is exactly as before that session.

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
- **Q-011** (answered): When a card has been answered 'didn't know it' (level 0) and the session ends, when is it due again in a later session? → A card answered 'didn't know it' (level 0) is due again the next day.
- **Q-012** (answered): What happens to a card that is answered 'knew it' at the last level (reviewed after 21 days)? → A card answered 'knew it' at the last level stays at the last level and comes back every 21 days.
- **Q-013** (answered): When a student chooses 'study all cards anyway' because no card is due, are those answers recorded in the review schedule? → No, studying all cards anyway does not change the review schedule.
- **Q-014** (answered): Should there be maximum lengths or validation rules for deck names, card words, translations and notes? → Deck name required, up to 80 characters; front and back required, up to 200 characters each; note optional, up to 500 characters.
- **Q-015** (answered): Are cards that have never been studied treated as due, so they appear in the first study session of a deck? → Yes, new cards are due right away.
- **Q-016** (open): In 'study all cards anyway' mode, do the in-session rules still apply, i.e. a card answered 'didn't know it' comes back after 5 other cards and the session ends only when every card has been answered 'knew it'?

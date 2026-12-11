# Running the Flashcards app

A single Express/Node.js 22 process serving server-rendered HTML, with SQLite from
Node's built-in `node:sqlite` module (no native addon, no extra flags needed on
Node 22.23). All data lives in a SQLite file inside the named Docker volume
`flashcards-data`.

## Start

```sh
./run.sh
```

Then open <http://127.0.0.1:8000/> (the deck list; the smoke check uses `GET /`).

## Use

- Create a deck with the form on the home page.
- Open a deck to see it, add cards on `/decks/<id>/edit`.
- Study with `/decks/<id>/study` (due cards) or `study-all`.
- Your decks and progress are tied to a `visitorId` cookie, so use the same browser to
  see your own decks again.

## Change settings

Settings are environment variables with defaults (see `config.example`):

- `PORT` – port opened on this machine only (default `8000`). The container always
  listens on `3000`; this variable is not passed into the container.
- `DATABASE_FILE` – database path inside the container (default
  `/app/data/flashcards.db`); keep it under `/app/data` so it stays in the volume.
- `NODE_ENV` – default `production`.

Example:

```sh
PORT=9000 ./run.sh
```

## Stop

```sh
./run.sh stop
```

Data stays in the named volume `flashcards-data` and is reused on the next start.

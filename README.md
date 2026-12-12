# CACTUC — Herati Nah-Ragak

Telegram Mini App + bot for a 9-vs-9 sliding mill game.

## Included
- Mandatory profile via `/start` in Telegram.
- Bot menu: start game, about, guide.
- Nine pieces per player; alternating placement of all 18 pieces.
- Mill creation and capture into the center bowl (captured pieces are shown in the bowl).
- Sliding only along connected adjacent points; no jumping.
- Play against a basic tactical bot or invite one friend to a room.
- Three board themes, three piece palettes, individual generated tone toggle.
- No match history, scores, ranking, or completed-game records are stored.
- SQLite stores only display profiles and preferences.

## GitHub layout
Keep the `app` folder and root files exactly as supplied in this ZIP.

## Render
Build: `pip install -r requirements.txt`
Start: `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
Runtime: Python 3.13.5

Environment variables:
- `BOT_TOKEN`: BotFather token (Render only; never commit it)
- `BOT_USERNAME`: bot username without `@`
- `PUBLIC_BASE_URL`: full Render URL, e.g. `https://your-service.onrender.com`
- `WEBHOOK_SECRET`: a secret string (Render can generate it)
- `DATA_DIR`: `/var/data` when a persistent disk is mounted; otherwise `./data`
- `ABOUT_TEXT`: optional about text

Attach a persistent disk at `/var/data` if you want profiles/preferences to survive restarts. Match rooms and active games are intentionally memory-only and disappear after a restart; no match history is recorded.

## Telegram setup
1. Set the bot token and username in Render environment variables.
2. Set `PUBLIC_BASE_URL` to the Render service URL.
3. Deploy. The app configures Telegram webhook at `/telegram/webhook`; it does not use polling, avoiding `getUpdates` conflicts.
4. Open the bot and send `/start`, create a profile, then use the Mini App button.

## Important
The AI opponent is a basic tactical opponent, not a learning AI. The rules engine implements a standard 24-point Nine Men's Morris-style board with the requested 9 pieces each, alternating placement, mill captures, and adjacent sliding. Confirm any local Herati rule variations before public launch. Friend rooms are single-process in-memory rooms; use one Render instance and one worker. For high availability/multiple instances, replace room memory with Redis or a database-backed real-time service.

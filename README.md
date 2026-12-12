# Cactuc — first deployment package

This is the first deployable foundation, not the finished game. It provides a Telegram bot menu, mandatory first-time display-name profile, a served Mini App shell, and basic local settings preview. It does not store match history, wins, losses, scores, or past-game records.

## GitHub
Create a repository named `cactuc-game` and upload the contents of this folder to its root.

## Render
Create **New + → Web Service**, connect the repository, choose Python, and use:
- Build: `pip install -r requirements.txt`
- Start: `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
- Instance: Starter

Set environment variables in Render (never in GitHub):
- `BOT_TOKEN` = your BotFather token
- `BOT_USERNAME` = bot username without @
- `PUBLIC_BASE_URL` = your Render URL, e.g. `https://cactuc-game.onrender.com`
- `ABOUT_TEXT` = optional About text

## Persistent profiles
This starter uses SQLite under `DATA_DIR` (default `./data`). Render's normal filesystem is ephemeral. To keep profiles across restarts/deploys, attach a Render persistent disk mounted at `/var/data`, then set `DATA_DIR=/var/data`. A disk may add cost, so check the total before confirming. The $7 Web Service alone does not guarantee durable profile storage.

## Telegram Mini App
After deployment, use BotFather's Mini App/menu-button setup and set the Web App URL to your Render service URL. The bot also sends a Mini App button after profile creation.

## Test
Open `/health` on your Render URL; it should return `{"ok":true,"service":"cactuc"}`. Then send `/start` to your bot.

## Security
Never upload the bot token or `.env` file to GitHub. If exposed, revoke it through BotFather and create a new one.

## Next stage
The actual board engine, exact Herati rules, sequential placement of all 18 pieces, sliding-only moves, mill/capture rules, center tray, bot opponent, friend rooms, invitation links, server-backed preferences, audio controls, and final themes are NOT implemented yet. They will be built and tested in later stages.

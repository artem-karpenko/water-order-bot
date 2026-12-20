# Water Order Bot

A Telegram bot for ordering water delivery, built with TypeScript and Node.js. It runs as a single Docker container on a VPS, receives Telegram updates via long polling, sends orders through the Gmail API, and watches Gmail for the supplier's reply.

## Features

- **Telegram bot interface** with inline buttons
- **Water delivery ordering** by email (Gmail API)
- **Reply monitoring**: checks Gmail every 2 minutes while an order is pending and notifies the chat; reminds every 24 h without a reply
- **Whitelist-based access control**
- **SQLite order store** on a Docker volume (no external database)

## Quick start (local)

Requires Node.js 22.13 or newer.

```bash
npm install
cp .env.example .env.dev   # use a separate TEST bot token here, see below
npm run dev                # builds and runs with .env.dev
```

Use a **test bot** from [@BotFather](https://t.me/botfather) and your **own email address** in `EMAIL_SENDER_FILTER` for local runs. Starting the bot with the production token switches production Telegram traffic to your machine, and the supplier address would receive real orders.

## Bot commands

- `/start` - show the main menu
- **Order water** - send the order email (one pending order per user and chat)
- **Read latest email** - show the most recent email from the supplier

## Deployment

The bot runs on the Hetzner VPS with Docker Compose in `/opt/water-order-bot`, next to the other bot. Deploy with:

```powershell
.\scripts\deploy.ps1 -DeployHost user@your-vps    # PowerShell
```

```bash
DEPLOY_HOST=user@your-vps npm run deploy          # Git Bash / WSL
```

See [DEPLOYMENT.md](DEPLOYMENT.md) for first-time setup, cutover from Azure, and operations.

## Project structure

```
src/
├── server.ts                 # Entry point: long polling + reply monitor interval
├── replyMonitor.ts           # Checks Gmail for replies to pending orders
└── shared/
    ├── bot.ts                # Telegraf bot and handlers
    ├── services/
    │   ├── gmailService.ts   # Gmail API integration
    │   └── orderTracker.ts   # Pending orders in SQLite (node:sqlite)
    └── utils/logger.ts       # Timestamped console logger
```

## Configuration

Environment variables (`.env` on the server, see `.env.example`):

- `TELEGRAM_BOT_TOKEN` - Telegram bot token
- `WHITELISTED_USER_IDS` - comma-separated allowed Telegram user IDs
- `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN` - Gmail OAuth credentials
- `EMAIL_SENDER_FILTER` - supplier address to send orders to and monitor
- `EMAIL_ORDER_SUBJECT`, `EMAIL_ORDER_BODY` - order email content
- `REPLY_CHECK_INTERVAL_MINUTES` - optional, default 2
- `DB_PATH` - optional, default `./data/orders.db` (`/data/orders.db` in Docker)

See [GMAIL_SETUP.md](GMAIL_SETUP.md) for Gmail API setup.

## License

ISC

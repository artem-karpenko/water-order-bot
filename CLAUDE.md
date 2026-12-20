# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Water Order Bot is a TypeScript/Node.js Telegram bot for ordering water delivery. It runs as one long-lived Docker container on a Hetzner VPS (Docker Compose in `/opt/water-order-bot`). It sends orders via the Gmail API, monitors Gmail for supplier replies, and keeps pending orders in SQLite.

## Architecture

- `src/server.ts` - entry point. Launches the Telegraf bot with **long polling** (`bot.launch()` deletes any webhook first, keeping queued updates) and runs the reply monitor every `REPLY_CHECK_INTERVAL_MINUTES` (default 2) with an overlap guard. Handles SIGINT/SIGTERM.
- `src/replyMonitor.ts` - `runReplyMonitor(bot, logger)`: reads pending orders; only if there are any, checks Gmail for a reply, notifies the chat, marks the order complete, or sends a reminder every 24 h.
- `src/shared/bot.ts` - Telegraf bot, whitelist middleware, `/start` and inline button handlers (order water, read latest email).
- `src/shared/services/gmailService.ts` - Gmail API (OAuth2 refresh token): send order, read latest email, find and archive replies.
- `src/shared/services/orderTracker.ts` - pending orders in SQLite via the built-in `node:sqlite` (`DatabaseSync`), table `pending_orders`, file at `DB_PATH`.
- `src/shared/utils/logger.ts` - timestamped console logger.

There is no HTTP server and no webhook. Never call `setWebhook` for this bot.

## Commands

```bash
npm install
npm run build        # tsc -> dist/
npm run dev          # build + run with .env.dev (use a TEST bot token and your own email)
npm start            # run dist/server.js (used in Docker)
DEPLOY_HOST=user@vps npm run deploy   # scp sources + docker compose up -d --build on the VPS (bash)
.\scripts\deploy.ps1 -DeployHost user@vps   # same, from PowerShell (npm run deploy:ps)
```

Running locally with the production token moves production traffic to the local machine (long polling), so always use a separate test bot.

`node:sqlite` needs Node 22.13+; it prints an ExperimentalWarning, silenced with `--disable-warning=ExperimentalWarning`.

## Configuration

Environment variables (see `.env.example`): `TELEGRAM_BOT_TOKEN`, `WHITELISTED_USER_IDS`, `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN`, `EMAIL_SENDER_FILTER`, `EMAIL_ORDER_SUBJECT`, `EMAIL_ORDER_BODY`, optional `REPLY_CHECK_INTERVAL_MINUTES`, `DB_PATH`.

On the VPS they live in `/opt/water-order-bot/.env` (chmod 600), loaded by Compose `env_file`. The deploy script never copies `.env`.

## Deployment

- `Dockerfile`: multi-stage `node:22-alpine`, runs as `node`, SQLite at `/data/orders.db`.
- `docker-compose.yml`: builds on the server, `restart: unless-stopped`, volume `water-data:/data`, 256 MB limit, json-file log rotation.
- `scripts/deploy.sh` / `scripts/deploy.ps1` (same steps, bash / PowerShell): copy `Dockerfile .dockerignore docker-compose.yml package*.json tsconfig.json src` to `DEPLOY_DIR` (default `/opt/water-order-bot`) and rebuild.

See `DEPLOYMENT.md` for setup, cutover from the old Azure Functions deployment, rollback and operations.

## Adding features

- New command or button: add a handler in `src/shared/bot.ts` (inline keyboards via `Markup.inlineKeyboard`).
- New periodic job: add a function and schedule it in `src/server.ts` like the reply monitor (keep an overlap guard).
- Order store changes: update the `CREATE TABLE` in `orderTracker.ts`; existing files on the volume need a migration (`ALTER TABLE`).

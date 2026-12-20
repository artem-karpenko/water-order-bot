# Deployment (Hetzner VPS, Docker Compose)

The bot runs as one container on the Hetzner VPS (CX23, x86-64), in its own Compose project at `/opt/water-order-bot`, next to famibot in `/opt/famibot`. It uses Telegram long polling, so it needs no open port, domain, TLS certificate or reverse proxy. Pending orders live in a SQLite file on the `water-data` Docker volume.

## First-time setup on the VPS

1. Create the folder and the secrets file:

   ```bash
   mkdir -p /opt/water-order-bot
   nano /opt/water-order-bot/.env      # fill in from .env.example
   chmod 600 /opt/water-order-bot/.env
   ```

   Values come from the old Azure Function App settings (`az functionapp config appsettings list -n water-order-bot-func -g yozh`) or your local `.env`. Not needed anymore: `AzureWebJobsStorage`, `FUNCTIONS_WORKER_RUNTIME`, `AZURE_STORAGE_CONNECTION_STRING`, `TELEGRAM_SECRET_TOKEN`.

2. From your machine, copy the code and start it. In PowerShell:

   ```powershell
   .\scripts\deploy.ps1 -DeployHost user@your-vps
   # or: $env:DEPLOY_HOST = "user@your-vps"; npm run deploy:ps
   ```

   In Git Bash or WSL:

   ```bash
   DEPLOY_HOST=user@your-vps npm run deploy
   ```

   Both scripts (`scripts/deploy.ps1`, `scripts/deploy.sh`) copy the sources with `scp`, then run `docker compose up -d --build` on the server. They never touch the server's `.env`. Set `DEPLOY_DIR` (or `-DeployDir`) to use a folder other than `/opt/water-order-bot`.

## Test before cutover

Run a separate test bot first: a token from @BotFather and your own address in `EMAIL_SENDER_FILTER`, so "Order water" doesn't reach the supplier. The test container has its own volume, so it never sees real orders. Check `/start`, the order flow, reply detection within about 2 minutes, and that a `docker compose restart` keeps pending orders.

## Cutover from Azure

Do it between orders, when nothing is pending (an open order would not be carried over).

1. Note the current webhook: `curl https://api.telegram.org/bot<TOKEN>/getWebhookInfo`
2. Stop Azure (webhook and timer): `az functionapp stop -n water-order-bot-func -g yozh`
3. Put the production `.env` on the VPS and deploy (`.\scripts\deploy.ps1` or `npm run deploy`). On start, the bot deletes the webhook (keeping queued updates) and starts long polling.
4. Verify: `getWebhookInfo` shows an empty URL, `/start` answers, and `docker logs water-order-bot` shows "Bot started with long polling".

## Rollback

```bash
# on the VPS
cd /opt/water-order-bot && docker compose down
# locally
az functionapp start -n water-order-bot-func -g yozh
curl -X POST "https://api.telegram.org/bot<TOKEN>/setWebhook" \
  -d "url=https://water-order-bot-func.azurewebsites.net/api/telegram-webhook" \
  -d "secret_token=<TELEGRAM_SECRET_TOKEN>"
```

Orders placed on the VPS are not carried back. This works until the Azure resource group is deleted.

## Decommission Azure (after about a week)

```bash
az group delete -n yozh
```

Also check whether the `yozhdev` registry lives in another group (`az acr show -n yozhdev --query resourceGroup`), and delete the old GitHub Actions service principal in Entra ID plus the `AZURE_*` GitHub repository secrets.

## Operations

| Task | Command (in `/opt/water-order-bot`) |
|---|---|
| Logs | `docker logs -f water-order-bot` (rotated: 3 x 10 MB) |
| Restart | `docker compose restart` |
| Status | `docker compose ps` |
| Stop | `docker compose down` (the volume and orders stay) |
| Back up orders | `docker run --rm -v water-order-bot_water-data:/data -v "$PWD":/backup alpine cp /data/orders.db /backup/orders-$(date +%F).db` |

The container restarts automatically after crashes and VPS reboots (`restart: unless-stopped`).

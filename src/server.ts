/**
 * Entry point for the long-running bot process (Docker on the VPS).
 * - Receives Telegram updates via long polling (no public port or webhook needed).
 * - Runs the reply monitor every REPLY_CHECK_INTERVAL_MINUTES (default 2).
 */

import bot from './shared/bot';
import { runReplyMonitor } from './replyMonitor';
import { orderTracker } from './shared/services/orderTracker';
import { consoleLogger as logger } from './shared/utils/logger';

const intervalMinutes = Number(process.env.REPLY_CHECK_INTERVAL_MINUTES) || 2;

let monitorRunning = false;

async function monitorTick(): Promise<void> {
  if (monitorRunning) {
    logger.warn('Previous reply monitor run still in progress - skipping this tick');
    return;
  }
  monitorRunning = true;
  try {
    await runReplyMonitor(bot, logger);
  } catch (error) {
    logger.error('Reply monitor failed:', error);
  } finally {
    monitorRunning = false;
  }
}

// Log handler errors instead of crashing the polling loop
bot.catch((error, ctx) => {
  logger.error(`Error while handling update ${ctx.update.update_id}:`, error);
});

const monitorTimer = setInterval(monitorTick, intervalMinutes * 60 * 1000);

function shutdown(signal: string): void {
  logger.log(`${signal} received - shutting down`);
  clearInterval(monitorTimer);
  bot.stop(signal);
  orderTracker.close();
}

process.once('SIGINT', () => shutdown('SIGINT'));
process.once('SIGTERM', () => shutdown('SIGTERM'));

// launch() removes any existing webhook (keeping queued updates) and starts long polling.
// Its promise resolves only when polling stops.
bot
  .launch(() => {
    logger.log(`Bot started with long polling; reply monitor every ${intervalMinutes} min`);
    void monitorTick();
  })
  .catch((error) => {
    logger.error('Bot failed to start or stopped with an error:', error);
    clearInterval(monitorTimer);
    process.exit(1);
  });

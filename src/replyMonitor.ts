import { Telegraf, Markup } from 'telegraf';
import { GmailService } from './shared/services/gmailService';
import { orderTracker, PendingOrder } from './shared/services/orderTracker';
import { Logger } from './shared/utils/logger';

/**
 * Reply Monitor
 * Called on an interval by server.ts. Reads pending orders from the local store and,
 * only if there are any, checks Gmail for supplier replies and notifies the chat.
 */
export async function runReplyMonitor(bot: Telegraf, logger: Logger): Promise<void> {
  const pendingOrders = await orderTracker.getPendingOrders();

  if (pendingOrders.size === 0) {
    // No Gmail calls when nothing is pending
    return;
  }

  logger.log(`📬 Checking ${pendingOrders.size} pending order(s) for replies...`);
  const gmailService = new GmailService(logger);

  for (const [trackingId, order] of pendingOrders.entries()) {
    try {
      logger.log(`🔍 Checking order ${trackingId} - sent to: ${order.emailSentTo}, subject: ${order.emailSubject}, date: ${order.sentAt.toISOString()}`);

      // Check for reply from the email recipient
      const reply = await gmailService.checkForReply(
        order.emailSentTo,
        order.emailSubject,
        order.sentAt
      );

      if (reply) {
        logger.log(`✉️  Reply received for order ${trackingId}!`);
        logger.log(`Reply content: ${reply.body.substring(0, 200)}...`);

        // Send notification (but don't let failure prevent order completion)
        try {
          await sendReplyNotification(bot, order.chatId, reply.body, logger);
        } catch (error) {
          logger.error(`Failed to send notification for order ${trackingId}:`, error);
          logger.warn('Order will still be marked as completed despite notification failure');
        }

        // Mark as completed (always execute, even if notification failed)
        await orderTracker.completePendingOrder(trackingId);
      } else {
        logger.log(`📭 No reply yet for order ${trackingId}`);
        await checkAndSendReminder(bot, trackingId, order, logger);
      }
    } catch (error) {
      logger.error(`Error checking order ${trackingId}:`, error);
      // Continue checking other orders
    }
  }
}

/**
 * Send Telegram notification about email reply
 */
async function sendReplyNotification(
  bot: Telegraf,
  chatId: number,
  replyBody: string,
  logger: Logger
): Promise<void> {
  const MAX_REPLY_LENGTH = 500;
  const truncatedReply = replyBody.length > MAX_REPLY_LENGTH
    ? replyBody.substring(0, MAX_REPLY_LENGTH) + '...'
    : replyBody;

  const message = `📨 *Reply Received!*\n\n` +
    `You have a new reply to your water delivery order:\n\n` +
    `${truncatedReply}`;

  const keyboard = Markup.inlineKeyboard([
    [Markup.button.callback('💧 Order water', 'action_order_water')],
    [Markup.button.callback('📧 Read latest email', 'action_read_email')]
  ]);

  await bot.telegram.sendMessage(chatId, message, { parse_mode: 'Markdown', ...keyboard });
  logger.log(`✅ Notification sent to chat ${chatId}`);
}

/**
 * Send a reminder if 24 hours have passed since the order (or the last reminder)
 */
async function checkAndSendReminder(
  bot: Telegraf,
  trackingId: string,
  order: PendingOrder,
  logger: Logger
): Promise<void> {
  const now = new Date();
  const hoursSinceOrder = (now.getTime() - order.sentAt.getTime()) / (1000 * 60 * 60);
  const lastReferenceTime = order.lastReminderAt || order.sentAt;
  const hoursSinceLastReminder = (now.getTime() - lastReferenceTime.getTime()) / (1000 * 60 * 60);

  if (hoursSinceLastReminder >= 24) {
    try {
      const message = `⏰ *No answer yet*\n\n` +
        `Your water delivery order sent ${Math.floor(hoursSinceOrder)} hours ago has not been answered yet.\n\n` +
        `I'll keep checking and notify you when a reply arrives.`;

      await bot.telegram.sendMessage(order.chatId, message, { parse_mode: 'Markdown' });
      logger.log(`⏰ Reminder sent for order ${trackingId} (${Math.floor(hoursSinceOrder)}h old)`);

      await orderTracker.updateLastReminder(trackingId);
    } catch (error) {
      logger.error(`Error sending reminder for order ${trackingId}:`, error);
    }
  }
}

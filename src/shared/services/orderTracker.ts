/**
 * SQLite Order Tracker Service
 * Persists pending water delivery orders in a local SQLite file (node:sqlite, no native deps).
 * The file lives at DB_PATH (default ./data/orders.db; /data/orders.db in Docker).
 */

import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { Logger, consoleLogger } from '../utils/logger';

interface PendingOrder {
  chatId: number;
  userId: number;
  messageId: number;
  emailSentTo: string;
  emailSubject: string;
  sentAt: Date;
  emailMessageId?: string;
  lastReminderAt?: Date;
}

interface OrderRow {
  tracking_id: string;
  chat_id: number;
  user_id: number;
  message_id: number;
  email_sent_to: string;
  email_subject: string;
  sent_at: string;
  email_message_id: string | null;
  last_reminder_at: string | null;
}

function rowToOrder(row: OrderRow): PendingOrder {
  return {
    chatId: row.chat_id,
    userId: row.user_id,
    messageId: row.message_id,
    emailSentTo: row.email_sent_to,
    emailSubject: row.email_subject,
    sentAt: new Date(row.sent_at),
    emailMessageId: row.email_message_id ?? undefined,
    lastReminderAt: row.last_reminder_at ? new Date(row.last_reminder_at) : undefined,
  };
}

class SqliteOrderTrackerService {
  private db: DatabaseSync | null = null;
  private logger: Logger;

  constructor(logger: Logger = consoleLogger) {
    this.logger = logger;
    // Lazy initialization - the database is opened on first use
  }

  setLogger(logger: Logger): void {
    this.logger = logger;
  }

  private getDb(): DatabaseSync {
    if (this.db) {
      return this.db;
    }

    const dbPath = process.env.DB_PATH || path.join(process.cwd(), 'data', 'orders.db');
    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }

    const db = new DatabaseSync(dbPath);
    db.exec('PRAGMA journal_mode = WAL;');
    db.exec(`
      CREATE TABLE IF NOT EXISTS pending_orders (
        tracking_id      TEXT PRIMARY KEY,
        chat_id          INTEGER NOT NULL,
        user_id          INTEGER NOT NULL,
        message_id       INTEGER NOT NULL,
        email_sent_to    TEXT NOT NULL,
        email_subject    TEXT NOT NULL,
        sent_at          TEXT NOT NULL,
        email_message_id TEXT,
        last_reminder_at TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_pending_orders_user ON pending_orders (user_id);
    `);

    this.logger.log(`✓ Order store opened: ${dbPath}`);
    this.db = db;
    return db;
  }

  /**
   * Add a new pending order to track
   */
  async addPendingOrder(order: PendingOrder): Promise<string> {
    // Unique tracking ID (underscore avoids conflicts with negative chatIds)
    const trackingId = `${order.chatId}_${order.userId}_${Date.now()}`;

    this.getDb()
      .prepare(`
        INSERT INTO pending_orders
          (tracking_id, chat_id, user_id, message_id, email_sent_to, email_subject, sent_at, email_message_id)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        trackingId,
        order.chatId,
        order.userId,
        order.messageId,
        order.emailSentTo,
        order.emailSubject,
        order.sentAt.toISOString(),
        order.emailMessageId ?? null,
      );

    this.logger.log(`📝 Tracking new order: ${trackingId}`);
    this.logger.log(`   Chat: ${order.chatId}, User: ${order.userId}`);
    this.logger.log(`   Sent to: ${order.emailSentTo}`);

    return trackingId;
  }

  /**
   * Get all pending orders
   */
  async getPendingOrders(): Promise<Map<string, PendingOrder>> {
    const rows = this.getDb()
      .prepare('SELECT * FROM pending_orders ORDER BY sent_at')
      .all() as unknown as OrderRow[];

    const orders = new Map<string, PendingOrder>();
    for (const row of rows) {
      orders.set(row.tracking_id, rowToOrder(row));
    }
    return orders;
  }

  /**
   * Get a specific pending order
   */
  async getPendingOrder(trackingId: string): Promise<PendingOrder | undefined> {
    const row = this.getDb()
      .prepare('SELECT * FROM pending_orders WHERE tracking_id = ?')
      .get(trackingId) as unknown as OrderRow | undefined;
    return row ? rowToOrder(row) : undefined;
  }

  /**
   * Mark order as completed (reply received)
   */
  async completePendingOrder(trackingId: string): Promise<void> {
    this.getDb().prepare('DELETE FROM pending_orders WHERE tracking_id = ?').run(trackingId);
    this.logger.log(`✅ Completing order: ${trackingId}`);
  }

  /**
   * Get count of pending orders
   */
  async getPendingCount(): Promise<number> {
    const row = this.getDb()
      .prepare('SELECT COUNT(*) AS count FROM pending_orders')
      .get() as unknown as { count: number };
    return row.count;
  }

  /**
   * Check if there's a pending order for a specific user in a specific chat
   */
  async hasPendingOrder(chatId: number, userId: number): Promise<PendingOrder | null> {
    const row = this.getDb()
      .prepare('SELECT * FROM pending_orders WHERE user_id = ? AND chat_id = ? LIMIT 1')
      .get(userId, chatId) as unknown as OrderRow | undefined;
    return row ? rowToOrder(row) : null;
  }

  /**
   * Update the last reminder time for an order
   */
  async updateLastReminder(trackingId: string): Promise<void> {
    this.getDb()
      .prepare('UPDATE pending_orders SET last_reminder_at = ? WHERE tracking_id = ?')
      .run(new Date().toISOString(), trackingId);
    this.logger.log(`🔔 Updated reminder time for order: ${trackingId}`);
  }

  /**
   * Close the database (on shutdown)
   */
  close(): void {
    this.db?.close();
    this.db = null;
  }
}

// Export singleton instance
export const orderTracker = new SqliteOrderTrackerService();
export type { PendingOrder };

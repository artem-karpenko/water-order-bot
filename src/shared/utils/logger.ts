/**
 * Minimal logger used across the bot.
 * Writes to stdout/stderr with an ISO timestamp, which `docker logs` picks up.
 */

export interface Logger {
  log(message: string, ...args: any[]): void;
  error(message: string, ...args: any[]): void;
  warn(message: string, ...args: any[]): void;
}

const timestamp = () => new Date().toISOString();

export const consoleLogger: Logger = {
  log: (message, ...args) => console.log(`${timestamp()} ${message}`, ...args),
  error: (message, ...args) => console.error(`${timestamp()} ERROR ${message}`, ...args),
  warn: (message, ...args) => console.warn(`${timestamp()} WARN ${message}`, ...args),
};

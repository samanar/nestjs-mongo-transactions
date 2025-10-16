import { AsyncLocalStorage } from "async_hooks";
import type { ClientSession } from "mongoose";

/**
 * AsyncLocalStorage to store the current transaction session.
 * This allows us to pass the session context to nested calls without
 * explicitly passing it through function parameters.
 */
const transactionStorage = new AsyncLocalStorage<ClientSession>();

/**
 * Get the current transaction session from AsyncLocalStorage.
 * Returns undefined if no transaction is active.
 */
export function getCurrentSession(): ClientSession | undefined {
  return transactionStorage.getStore();
}

/**
 * Run a callback with a given session stored in AsyncLocalStorage.
 * All nested MongoDB operations will automatically use this session.
 *
 * @param session - The MongoDB ClientSession to use
 * @param callback - The function to execute within the transaction context
 * @returns The result of the callback
 */
export function runWithSession<T>(
  session: ClientSession,
  callback: () => T | Promise<T>
): T | Promise<T> {
  return transactionStorage.run(session, callback);
}

/**
 * Get the AsyncLocalStorage instance (useful for testing or advanced use cases)
 */
export function getTransactionStorage(): AsyncLocalStorage<ClientSession> {
  return transactionStorage;
}

import { mongooseTransactionPlugin } from "./mongoose.transaction.plugin";
import type { Connection } from "mongoose";

/**
 * Helper function to register the transaction plugin globally on a Mongoose connection.
 * This should be called when setting up your Mongoose connection in NestJS.
 *
 * Usage in your module:
 * ```typescript
 * @Module({
 *   imports: [
 *     MongooseModule.forRootAsync({
 *       useFactory: () => ({
 *         uri: 'mongodb://localhost:27017/mydb',
 *         connectionFactory: (connection) => {
 *           registerTransactionPlugin(connection);
 *           return connection;
 *         },
 *       }),
 *     }),
 *   ],
 * })
 * export class AppModule {}
 * ```
 *
 * @param connection - The Mongoose connection to register the plugin on
 */
export function registerTransactionPlugin(connection: Connection): void {
  // Register the plugin globally for all models on this connection
  connection.plugin(mongooseTransactionPlugin);
}

/**
 * Alternative: Helper to create a connection factory that registers the plugin.
 * This is useful for a more functional approach.
 *
 * Usage:
 * ```typescript
 * @Module({
 *   imports: [
 *     MongooseModule.forRootAsync({
 *       useFactory: () => ({
 *         uri: 'mongodb://localhost:27017/mydb',
 *         connectionFactory: createTransactionConnectionFactory(),
 *       }),
 *     }),
 *   ],
 * })
 * export class AppModule {}
 * ```
 */
export function createTransactionConnectionFactory() {
  return (connection: Connection) => {
    registerTransactionPlugin(connection);
    return connection;
  };
}

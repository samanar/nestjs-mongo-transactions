import { InjectConnection } from "@nestjs/mongoose";
import type { Connection } from "mongoose";
import { runWithSession } from "./transaction.context";

/**
 * Symbol to store the injected connection in the class instance
 */
const CONNECTION_SYMBOL = Symbol("mongoose:connection");

/**
 * Method decorator that wraps the method execution in a MongoDB transaction.
 *
 * All MongoDB operations within the decorated method (and nested calls) will be
 * executed within the same transaction. If any operation fails, the entire
 * transaction will be rolled back.
 *
 * Usage:
 * ```typescript
 * @Injectable()
 * class MyService {
 *   @Transaction()
 *   async myMethod() {
 *     // All MongoDB operations here will be in a transaction
 *     await this.model.create({ ... });
 *     await this.anotherService.saveData(); // Also in same transaction
 *   }
 * }
 * ```
 *
 * @param connectionName - Optional name of the Mongoose connection to use.
 *                        If not provided, uses the default connection.
 */
export function Transaction(connectionName?: string): MethodDecorator {
  return function (
    target: any,
    propertyKey: string | symbol,
    descriptor: PropertyDescriptor
  ) {
    // Store the original method
    const originalMethod = descriptor.value;

    // Inject the Mongoose connection into the class
    // This is done at class level, not instance level
    const injectConnection = InjectConnection(connectionName);

    // Create a property on the class prototype to hold the connection
    const connectionKey = CONNECTION_SYMBOL;

    // If the connection hasn't been injected yet, inject it
    if (!target[connectionKey]) {
      // Use property injection for the connection
      injectConnection(target, connectionKey as any);
    }

    // Replace the method with our transaction wrapper
    descriptor.value = async function (...args: any[]) {
      // Get the connection from the instance
      const connection: Connection = (this as any)[connectionKey];

      if (!connection) {
        throw new Error(
          `@Transaction decorator: Mongoose connection not found. ` +
            `Make sure MongooseModule is properly configured and imported.`
        );
      }

      // Start a session
      const session = await connection.startSession();

      try {
        // Start the transaction
        session.startTransaction();

        // Execute the original method within the transaction context
        const result = await runWithSession(session, () =>
          originalMethod.apply(this, args)
        );

        // If successful, commit the transaction
        await session.commitTransaction();

        return result;
      } catch (error) {
        // If any error occurs, abort the transaction
        await session.abortTransaction();
        throw error;
      } finally {
        // Always end the session
        await session.endSession();
      }
    };

    return descriptor;
  };
}

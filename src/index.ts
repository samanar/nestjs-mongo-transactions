// Export the main decorator
export { Transaction } from "./transaction.decorator";

// Export the plugin and helper functions
export { mongooseTransactionPlugin } from "./mongoose.transaction.plugin";

export {
  registerTransactionPlugin,
  createTransactionConnectionFactory,
} from "./nest.plugin.helper";

// Export context utilities (for advanced use cases)
export {
  getCurrentSession,
  runWithSession,
  getTransactionStorage,
} from "./transaction.context";

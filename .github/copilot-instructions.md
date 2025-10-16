# NestJS MongoDB Transactions - AI Agent Instructions

## Project Overview

This is an **NPM package** (not an application) that provides a `@Transaction` decorator for NestJS applications using MongoDB/Mongoose. The core architecture uses **AsyncLocalStorage** to propagate transaction context through nested async calls without explicit parameter passing.

## Architecture: Three-Layer System

1. **Transaction Context** (`transaction.context.ts`): AsyncLocalStorage wrapper that stores `ClientSession` in async context
2. **Transaction Decorator** (`transaction.decorator.ts`): Method decorator that starts/commits/aborts transactions and runs code in AsyncLocalStorage context
3. **Mongoose Plugin** (`mongoose.transaction.plugin.ts`): Intercepts all Mongoose operations (queries, saves, aggregations) and injects the session from AsyncLocalStorage

**Key Insight**: The decorator puts a session in AsyncLocalStorage → the plugin retrieves it → all nested MongoDB calls automatically use the same transaction.

## Critical Implementation Details

### Decorator Pattern

- Uses `InjectConnection()` from `@nestjs/mongoose` to inject the connection at class level
- Stores connection in a Symbol property to avoid naming conflicts
- Wraps the original method with transaction lifecycle: `startSession()` → `startTransaction()` → `runWithSession()` → `commitTransaction()`/`abortTransaction()` → `endSession()`

### Plugin Middleware Hooks

- Pre-hooks for 17 query operations (find, update, delete, etc.) via `attachSessionToQuery`
- Special handling for `aggregate` (uses `.session()` method)
- Special handling for `save` (uses `$session()` method on document instances)
- Always checks if session already exists to avoid double-setting

### Connection Factory Pattern

Two registration approaches:

```typescript
// Approach 1: Direct registration
connectionFactory: (connection) => {
  registerTransactionPlugin(connection);
  return connection;
};

// Approach 2: Factory function
connectionFactory: createTransactionConnectionFactory();
```

## Development Workflow

### Build & Test

```bash
npm run build                    # TypeScript compilation to dist/
npm run prepublishOnly           # Auto-runs build before publishing
```

### Testing Requirements

- MongoDB **must** run as a replica set (transactions require it)
- Local: `mongod --replSet rs0` then `rs.initiate()`
- Docker: See TESTING.md for complete setup

### Package Structure

```
src/           → TypeScript source
dist/          → Compiled output (gitignored, npm-published)
*.md           → Documentation (README, EXAMPLE_USAGE, TESTING)
```

## Code Conventions

### TypeScript Strictness

- `strict: true` in tsconfig.json
- Uses `type` imports for type-only imports (`import type { ... }`)
- Decorator metadata enabled: `experimentalDecorators`, `emitDecoratorMetadata`

### Error Handling

- Decorator always aborts transaction on error and re-throws
- Plugin functions are defensive: check if session exists before setting
- Connection injection error provides actionable message about MongooseModule setup

### Naming Patterns

- Public API: `Transaction`, `createTransactionConnectionFactory`, `registerTransactionPlugin`
- Internal: `getCurrentSession`, `runWithSession`, `mongooseTransactionPlugin`
- Symbol for internal state: `CONNECTION_SYMBOL`

## Common Development Tasks

### Adding New Mongoose Operation Support

1. Check Mongoose docs for operation type (query/aggregate/document)
2. Add to appropriate hook array in `mongoose.transaction.plugin.ts`
3. Test with EXAMPLE_USAGE.md patterns

### Modifying Transaction Lifecycle

Edit `transaction.decorator.ts` - the entire lifecycle is in the `descriptor.value` function:

- Session management: start/end session
- Transaction control: start/commit/abort
- Context propagation: `runWithSession()`

### Debugging Transaction Context

```typescript
import { getCurrentSession } from "./transaction.context";
const session = getCurrentSession();
console.log("In transaction?", !!session, session?.id);
```

## External Dependencies

### Peer Dependencies (required by users)

- `@nestjs/common` ≥9: Provides decorator infrastructure
- `@nestjs/mongoose` ≥9: Provides `InjectConnection`
- `mongoose` ≥7: Database driver with transaction support
- `reflect-metadata` ≥0.1.13: Required for NestJS decorators

### No Runtime Dependencies

Package has zero production dependencies - only peer deps and dev deps (TypeScript, Node types).

## Anti-Patterns to Avoid

❌ Don't nest `@Transaction` decorators - outer transaction wins, inner is ignored
❌ Don't mix manual session passing with decorator - use one approach
❌ Don't forget to export new public APIs from `src/index.ts`
❌ Don't commit `dist/` folder - it's generated and in .gitignore

## Documentation Standards

- README.md: User-facing API documentation with quick start
- EXAMPLE_USAGE.md: Complete working examples with full file structure
- TESTING.md: Local testing setup and integration test patterns
- All code: TSDoc comments explaining "why" not "what"

# Changelog

## [1.0.0] - 2025-10-16

### Added

- Initial release
- `@Transaction()` decorator for automatic transaction management
- AsyncLocalStorage-based context propagation
- Mongoose plugin for automatic session attachment
- Support for nested transaction calls
- Helper functions: `createTransactionConnectionFactory()`, `registerTransactionPlugin()`
- Context utilities: `getCurrentSession()`, `runWithSession()`, `getTransactionStorage()`
- Full TypeScript support with type definitions
- Comprehensive documentation and examples

### Features

- Automatic transaction management with decorator
- Context propagation through AsyncLocalStorage
- Support for all Mongoose operations (queries, aggregations, saves)
- Automatic rollback on errors
- Support for multiple database connections
- Zero configuration required for basic usage
- NestJS-native design with dependency injection support

### Documentation

- README.md with quick start guide
- EXAMPLE_USAGE.md with complete application example
- TESTING.md with testing strategies
- Inline JSDoc comments for all public APIs

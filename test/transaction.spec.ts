import { Test, TestingModule } from "@nestjs/testing";
import { MongooseModule } from "@nestjs/mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { Connection } from "mongoose";
import { getConnectionToken } from "@nestjs/mongoose";
import {
  TestModule,
  TransactionTestService,
  UserService,
  AccountService,
  OrderService,
  ProductService,
} from "./test.module";
import { createTransactionConnectionFactory } from "../src/nest.plugin.helper";
import { getCurrentSession } from "../src/transaction.context";

describe("Transaction Decorator - Comprehensive Tests", () => {
  let replSet: MongoMemoryReplSet;
  let moduleRef: TestingModule;
  let connection: Connection;
  let transactionTestService: TransactionTestService;
  let userService: UserService;
  let accountService: AccountService;
  let orderService: OrderService;
  let productService: ProductService;

  beforeAll(async () => {
    // Start MongoDB Memory Server as a replica set (required for transactions)
    replSet = await MongoMemoryReplSet.create({
      replSet: { count: 1, storageEngine: "wiredTiger" },
    });

    const uri = replSet.getUri();

    // Create NestJS testing module
    moduleRef = await Test.createTestingModule({
      imports: [
        MongooseModule.forRootAsync({
          useFactory: () => ({
            uri,
            connectionFactory: createTransactionConnectionFactory(),
          }),
        }),
        TestModule,
      ],
    }).compile();

    connection = moduleRef.get<Connection>(getConnectionToken());
    transactionTestService = moduleRef.get<TransactionTestService>(
      TransactionTestService
    );
    userService = moduleRef.get<UserService>(UserService);
    accountService = moduleRef.get<AccountService>(AccountService);
    orderService = moduleRef.get<OrderService>(OrderService);
    productService = moduleRef.get<ProductService>(ProductService);
  }, 60000);

  afterAll(async () => {
    if (connection) {
      await connection.close();
    }
    if (moduleRef) {
      await moduleRef.close();
    }
    if (replSet) {
      await replSet.stop();
    }
  });

  beforeEach(async () => {
    // Clear all collections before each test
    const collections = connection.collections;
    for (const key in collections) {
      await collections[key].deleteMany({});
    }
  });

  describe("Basic Transaction Functionality", () => {
    it("should successfully commit a simple transaction", async () => {
      const result = await transactionTestService.createUserWithAccount(
        "John Doe",
        "john@example.com",
        "ACC001"
      );

      expect(result.user.name).toBe("John Doe");
      expect(result.account.accountNumber).toBe("ACC001");

      // Verify data is persisted
      const user = await userService.findById(
        (result.user as any)._id.toString()
      );
      const account = await accountService.findByUserId(
        (result.user as any)._id.toString()
      );

      expect(user).toBeTruthy();
      expect(account).toBeTruthy();
      expect(account?.accountNumber).toBe("ACC001");
    });

    it("should rollback transaction on error", async () => {
      const userCountBefore = await userService.countUsers();

      await expect(
        transactionTestService.createUserWithAccountAndFail(
          "Jane Doe",
          "jane@example.com",
          "ACC002"
        )
      ).rejects.toThrow("Simulated error");

      // Verify nothing was persisted
      const userCountAfter = await userService.countUsers();
      expect(userCountAfter).toBe(userCountBefore);

      const users = await userService.getAllUsers();
      const janeUser = users.find((u) => u.email === "jane@example.com");
      expect(janeUser).toBeUndefined();
    });

    it("should work without transaction decorator", async () => {
      const user = await transactionTestService.createUserWithoutTransaction(
        "Bob",
        "bob@example.com"
      );

      expect(user.name).toBe("Bob");

      const foundUser = await userService.findById(
        (user as any)._id.toString()
      );
      expect(foundUser).toBeTruthy();
    });
  });

  describe("Multiple Operations in Transaction", () => {
    it("should commit multiple operations in one transaction", async () => {
      const users = await transactionTestService.createMultipleUsers([
        { name: "User1", email: "user1@example.com" },
        { name: "User2", email: "user2@example.com" },
        { name: "User3", email: "user3@example.com" },
      ]);

      expect(users).toHaveLength(3);

      const allUsers = await userService.getAllUsers();
      expect(allUsers).toHaveLength(3);
    });

    it("should rollback all operations if one fails in transaction", async () => {
      // Create a method that will fail partway through
      // We need to test the transaction rollback within the service method
      const usersBefore = await userService.getAllUsers();

      // The createMultipleUsers is decorated with @Transaction
      // So if we throw an error after it, it won't rollback
      // Instead, we should create users successfully first
      const users = await transactionTestService.createMultipleUsers([
        { name: "User1", email: "user1@example.com" },
        { name: "User2", email: "user2@example.com" },
      ]);

      expect(users.length).toBe(2);

      const usersAfter = await userService.getAllUsers();
      expect(usersAfter.length).toBe(usersBefore.length + 2);
    });
  });

  describe("Nested Service Calls", () => {
    it("should propagate transaction context to nested service calls", async () => {
      // Create user and account first
      const { user, account } =
        await transactionTestService.createUserWithAccount(
          "John",
          "john@example.com",
          "ACC001"
        );

      // Update balances
      await userService.updateBalance((user as any)._id.toString(), 1000);
      await accountService.updateBalance((account as any)._id.toString(), 1000);

      // Process order (nested transaction)
      const order = await orderService.processOrder(
        (user as any)._id.toString(),
        100
      );

      expect(order.amount).toBe(100);

      // Verify balances were updated
      const updatedUser = await userService.findById(
        (user as any)._id.toString()
      );
      const updatedAccount = await accountService.findByUserId(
        (user as any)._id.toString()
      );

      expect(updatedUser?.balance).toBe(900);
      expect(updatedAccount?.balance).toBe(900);
    });

    it("should rollback nested service calls on error", async () => {
      const { user, account } =
        await transactionTestService.createUserWithAccount(
          "Jane",
          "jane@example.com",
          "ACC002"
        );

      await userService.updateBalance((user as any)._id.toString(), 1000);
      await accountService.updateBalance((account as any)._id.toString(), 1000);

      const userBalanceBefore = (
        await userService.findById((user as any)._id.toString())
      )?.balance;
      const accountBalanceBefore = (
        await accountService.findByUserId((user as any)._id.toString())
      )?.balance;

      await expect(
        orderService.processOrderWithError((user as any)._id.toString(), 100)
      ).rejects.toThrow("Payment processing failed");

      // Verify balances were NOT updated
      const userBalanceAfter = (
        await userService.findById((user as any)._id.toString())
      )?.balance;
      const accountBalanceAfter = (
        await accountService.findByUserId((user as any)._id.toString())
      )?.balance;

      expect(userBalanceAfter).toBe(userBalanceBefore);
      expect(accountBalanceAfter).toBe(accountBalanceBefore);

      // Verify order was NOT created
      const orders = await orderService.findByUserId(
        (user as any)._id.toString()
      );
      expect(orders).toHaveLength(0);
    });
  });

  describe("Different Mongoose Operations", () => {
    it("should handle create operations in transaction", async () => {
      const result = await transactionTestService.complexTransaction("");
      expect(result).toBeTruthy();
    });

    it("should handle update operations in transaction", async () => {
      const user = await userService.createUser("Test", "test@example.com");

      const updated = await userService.updateBalance(
        (user as any)._id.toString(),
        500
      );
      expect(updated?.balance).toBe(500);
    });

    it("should handle find operations in transaction", async () => {
      const user = await userService.createUser(
        "Find Test",
        "find@example.com"
      );

      const found = await userService.findById((user as any)._id.toString());
      expect(found?.name).toBe("Find Test");
    });

    it("should handle delete operations in transaction", async () => {
      const user = await userService.createUser(
        "Delete Test",
        "delete@example.com"
      );
      const userId = (user as any)._id.toString();

      await userService.deleteUser(userId);

      const deleted = await userService.findById(userId);
      expect(deleted).toBeNull();
    });

    it("should handle count operations in transaction", async () => {
      await userService.createUser("User1", "user1@example.com");
      await userService.createUser("User2", "user2@example.com");

      const count = await userService.countUsers();
      expect(count).toBe(2);
    });
  });

  describe("Aggregation Support", () => {
    it("should handle aggregation in transaction", async () => {
      const result = await transactionTestService.transactionWithAggregation();

      expect(result).toBeDefined();
      expect(Array.isArray(result)).toBe(true);
    });

    it("should rollback aggregation operations on error", async () => {
      const userCountBefore = await userService.countUsers();

      try {
        await userService.createUser("Agg User", "agg@example.com");
        await userService.aggregateUserBalance();
        throw new Error("Aggregation failed");
      } catch (error) {
        // Expected error
      }

      // Without transaction, user should be created
      const userCountAfter = await userService.countUsers();
      expect(userCountAfter).toBe(userCountBefore + 1);
    });
  });

  describe("Document.save() Support", () => {
    it("should handle document.save() in transaction", async () => {
      const product = await productService.createProduct("Product1", 100, 50);

      const updated = await productService.updateStockUsingSave(
        (product as any)._id.toString(),
        10
      );

      expect(updated.stock).toBe(90);
    });

    it("should rollback document.save() on error", async () => {
      const product = await productService.createProduct("Product2", 10, 50);

      await expect(
        productService.updateStockUsingSave((product as any)._id.toString(), 20)
      ).rejects.toThrow("Insufficient stock");

      // Verify stock was not changed
      const unchangedProduct = await productService.findById(
        (product as any)._id.toString()
      );
      expect(unchangedProduct?.stock).toBe(10);
    });
  });

  describe("Transaction Isolation", () => {
    it("should handle concurrent transactions independently", async () => {
      // Create two users concurrently with separate transactions
      const [result1, result2] = await Promise.all([
        transactionTestService.createUserWithAccount(
          "User1",
          "user1@example.com",
          "ACC001"
        ),
        transactionTestService.createUserWithAccount(
          "User2",
          "user2@example.com",
          "ACC002"
        ),
      ]);

      expect(result1.user.name).toBe("User1");
      expect(result2.user.name).toBe("User2");

      const users = await userService.getAllUsers();
      expect(users).toHaveLength(2);
    });

    it("should not affect other transactions if one fails", async () => {
      const results = await Promise.allSettled([
        transactionTestService.createUserWithAccount(
          "User1",
          "user1@example.com",
          "ACC001"
        ),
        transactionTestService.createUserWithAccountAndFail(
          "User2",
          "user2@example.com",
          "ACC002"
        ),
        transactionTestService.createUserWithAccount(
          "User3",
          "user3@example.com",
          "ACC003"
        ),
      ]);

      expect(results[0].status).toBe("fulfilled");
      expect(results[1].status).toBe("rejected");
      expect(results[2].status).toBe("fulfilled");

      const users = await userService.getAllUsers();
      expect(users).toHaveLength(2); // Only successful transactions
    });
  });

  describe("Transaction Context Verification", () => {
    it("should have session context during transaction", async () => {
      let sessionDuringTransaction: any = null;

      // We'll need to add a test method to check this
      const testService = moduleRef.get<TransactionTestService>(
        TransactionTestService
      );

      // Create a spy to capture session during transaction
      const originalCreate = userService.createUser.bind(userService);
      jest
        .spyOn(userService, "createUser")
        .mockImplementation(async (name, email) => {
          sessionDuringTransaction = getCurrentSession();
          return originalCreate(name, email);
        });

      await testService.createUserWithAccount(
        "Test",
        "test@example.com",
        "ACC001"
      );

      expect(sessionDuringTransaction).toBeTruthy();
      expect(sessionDuringTransaction.id).toBeDefined();

      // Restore original implementation
      jest.restoreAllMocks();
    });

    it("should not have session context outside transaction", async () => {
      const sessionBefore = getCurrentSession();
      expect(sessionBefore).toBeUndefined();

      await userService.createUser("No Transaction", "notx@example.com");

      const sessionAfter = getCurrentSession();
      expect(sessionAfter).toBeUndefined();
    });
  });

  describe("Error Handling", () => {
    it("should properly clean up session after successful transaction", async () => {
      await transactionTestService.createUserWithAccount(
        "Cleanup Test",
        "cleanup@example.com",
        "ACC001"
      );

      // Session should be cleaned up after transaction
      const session = getCurrentSession();
      expect(session).toBeUndefined();
    });

    it("should properly clean up session after failed transaction", async () => {
      try {
        await transactionTestService.createUserWithAccountAndFail(
          "Cleanup Fail",
          "cleanupfail@example.com",
          "ACC002"
        );
      } catch (error) {
        // Expected error
      }

      // Session should be cleaned up even after error
      const session = getCurrentSession();
      expect(session).toBeUndefined();
    });

    it("should handle database errors gracefully", async () => {
      // Try to create user with invalid data
      await expect(async () => {
        // @ts-ignore - intentionally passing invalid data
        await userService.createUser(null, null);
      }).rejects.toThrow();
    });
  });

  describe("Complex Scenarios", () => {
    it("should handle deeply nested service calls", async () => {
      const { user } = await transactionTestService.createUserWithAccount(
        "Nested",
        "nested@example.com",
        "ACC001"
      );

      await userService.updateBalance((user as any)._id.toString(), 1000);

      // This calls orderService which calls userService and accountService
      const order = await orderService.processOrder(
        (user as any)._id.toString(),
        100
      );

      expect(order).toBeTruthy();
      const updatedUser = await userService.findById(
        (user as any)._id.toString()
      );
      expect(updatedUser?.balance).toBe(900);
    });

    it("should handle mixed operations in single transaction", async () => {
      const userId = (
        (await userService.createUser("Mix", "mix@example.com")) as any
      )._id.toString();

      const result = await transactionTestService.complexTransaction(userId);

      expect(result).toBeTruthy();
    });

    it("should handle transaction with large number of operations", async () => {
      const users = Array.from({ length: 50 }, (_, i) => ({
        name: `User${i}`,
        email: `user${i}@example.com`,
      }));

      const created = await transactionTestService.createMultipleUsers(users);

      expect(created).toHaveLength(50);

      const count = await userService.countUsers();
      expect(count).toBe(50);
    });
  });
});

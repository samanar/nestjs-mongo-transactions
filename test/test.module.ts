import { Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, Schema as MongooseSchema } from "mongoose";
import { Transaction } from "../src/transaction.decorator";
import type { Document } from "mongoose";

// ============= Schemas =============

export interface User {
  name: string;
  email: string;
  balance: number;
}

export type UserDocument = User & Document;

export const UserSchema = new MongooseSchema<UserDocument>({
  name: { type: String, required: true },
  email: { type: String, required: true },
  balance: { type: Number, default: 0 },
});

export interface Account {
  userId: string;
  accountNumber: string;
  balance: number;
}

export type AccountDocument = Account & Document;

export const AccountSchema = new MongooseSchema<AccountDocument>({
  userId: { type: String, required: true },
  accountNumber: { type: String, required: true },
  balance: { type: Number, default: 0 },
});

export interface Order {
  userId: string;
  amount: number;
  status: string;
}

export type OrderDocument = Order & Document;

export const OrderSchema = new MongooseSchema<OrderDocument>({
  userId: { type: String, required: true },
  amount: { type: Number, required: true },
  status: { type: String, required: true },
});

export interface Product {
  name: string;
  stock: number;
  price: number;
}

export type ProductDocument = Product & Document;

export const ProductSchema = new MongooseSchema<ProductDocument>({
  name: { type: String, required: true },
  stock: { type: Number, required: true },
  price: { type: Number, required: true },
});

// ============= Services =============

@Injectable()
export class UserService {
  constructor(@InjectModel("User") private userModel: Model<UserDocument>) {}

  async createUser(name: string, email: string): Promise<UserDocument> {
    return this.userModel.create({ name, email, balance: 0 });
  }

  async findById(id: string): Promise<UserDocument | null> {
    return this.userModel.findById(id).exec();
  }

  async updateBalance(
    userId: string,
    amount: number
  ): Promise<UserDocument | null> {
    return this.userModel
      .findByIdAndUpdate(userId, { $inc: { balance: amount } }, { new: true })
      .exec();
  }

  async deleteUser(userId: string): Promise<void> {
    await this.userModel.findByIdAndDelete(userId).exec();
  }

  async countUsers(): Promise<number> {
    return this.userModel.countDocuments().exec();
  }

  async getAllUsers(): Promise<UserDocument[]> {
    return this.userModel.find().exec();
  }

  async aggregateUserBalance(): Promise<any[]> {
    return this.userModel
      .aggregate([
        { $group: { _id: null, totalBalance: { $sum: "$balance" } } },
      ])
      .exec();
  }
}

@Injectable()
export class AccountService {
  constructor(
    @InjectModel("Account") private accountModel: Model<AccountDocument>
  ) {}

  async createAccount(
    userId: string,
    accountNumber: string
  ): Promise<AccountDocument> {
    return this.accountModel.create({ userId, accountNumber, balance: 0 });
  }

  async findByUserId(userId: string): Promise<AccountDocument | null> {
    return this.accountModel.findOne({ userId }).exec();
  }

  async updateBalance(
    accountId: string,
    amount: number
  ): Promise<AccountDocument | null> {
    return this.accountModel
      .findByIdAndUpdate(
        accountId,
        { $inc: { balance: amount } },
        { new: true }
      )
      .exec();
  }
}

@Injectable()
export class OrderService {
  constructor(
    @InjectModel("Order") private orderModel: Model<OrderDocument>,
    private userService: UserService,
    private accountService: AccountService
  ) {}

  async createOrder(userId: string, amount: number): Promise<OrderDocument> {
    return this.orderModel.create({ userId, amount, status: "pending" });
  }

  async findByUserId(userId: string): Promise<OrderDocument[]> {
    return this.orderModel.find({ userId }).exec();
  }

  // Nested transaction test - calls other services
  @Transaction()
  async processOrder(userId: string, amount: number): Promise<OrderDocument> {
    // Create order
    const order = await this.createOrder(userId, amount);

    // Update user balance (nested call)
    await this.userService.updateBalance(userId, -amount);

    // Update account balance (nested call)
    const account = await this.accountService.findByUserId(userId);
    if (account) {
      await this.accountService.updateBalance(
        (account as any)._id.toString(),
        -amount
      );
    }

    return order;
  }

  // Transaction that will fail
  @Transaction()
  async processOrderWithError(
    userId: string,
    amount: number
  ): Promise<OrderDocument> {
    const order = await this.createOrder(userId, amount);
    await this.userService.updateBalance(userId, -amount);

    // This will cause rollback
    throw new Error("Payment processing failed");
  }
}

@Injectable()
export class ProductService {
  constructor(
    @InjectModel("Product") private productModel: Model<ProductDocument>
  ) {}

  async createProduct(
    name: string,
    stock: number,
    price: number
  ): Promise<ProductDocument> {
    return this.productModel.create({ name, stock, price });
  }

  async findById(id: string): Promise<ProductDocument | null> {
    return this.productModel.findById(id).exec();
  }

  // Test with document.save()
  @Transaction()
  async updateStockUsingSave(
    productId: string,
    quantity: number
  ): Promise<ProductDocument> {
    const product = await this.productModel.findById(productId).exec();
    if (!product) {
      throw new Error("Product not found");
    }

    product.stock -= quantity;

    if (product.stock < 0) {
      throw new Error("Insufficient stock");
    }

    return product.save();
  }

  async countProducts(): Promise<number> {
    return this.productModel.countDocuments().exec();
  }
}

@Injectable()
export class TransactionTestService {
  constructor(
    @InjectModel("User") private userModel: Model<UserDocument>,
    @InjectModel("Account") private accountModel: Model<AccountDocument>,
    private userService: UserService,
    private accountService: AccountService
  ) {}

  // Simple transaction - success case
  @Transaction()
  async createUserWithAccount(
    name: string,
    email: string,
    accountNumber: string
  ) {
    const user = await this.userService.createUser(name, email);
    const account = await this.accountService.createAccount(
      (user as any)._id.toString(),
      accountNumber
    );
    return { user, account };
  }

  // Transaction that fails - rollback test
  @Transaction()
  async createUserWithAccountAndFail(
    name: string,
    email: string,
    accountNumber: string
  ) {
    const user = await this.userService.createUser(name, email);
    await this.accountService.createAccount(
      (user as any)._id.toString(),
      accountNumber
    );
    throw new Error("Simulated error");
  }

  // Multiple operations in one transaction
  @Transaction()
  async createMultipleUsers(users: Array<{ name: string; email: string }>) {
    const createdUsers = [];
    for (const userData of users) {
      const user = await this.userService.createUser(
        userData.name,
        userData.email
      );
      createdUsers.push(user);
    }
    return createdUsers;
  }

  // Transaction with different operation types
  @Transaction()
  async complexTransaction(userId: string) {
    // Create
    const user = await this.userService.createUser("Test", "test@example.com");

    // Update
    await this.userService.updateBalance((user as any)._id.toString(), 100);

    // Find
    const foundUser = await this.userService.findById(
      (user as any)._id.toString()
    );

    // Delete
    if (userId) {
      await this.userService.deleteUser(userId);
    }

    return foundUser;
  }

  // Transaction with aggregation
  @Transaction()
  async transactionWithAggregation() {
    await this.userService.createUser("User1", "user1@test.com");
    await this.userService.createUser("User2", "user2@test.com");

    const result = await this.userService.aggregateUserBalance();

    return result;
  }

  // Test without transaction decorator
  async createUserWithoutTransaction(name: string, email: string) {
    return this.userService.createUser(name, email);
  }
}

// ============= Module =============

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: "User", schema: UserSchema },
      { name: "Account", schema: AccountSchema },
      { name: "Order", schema: OrderSchema },
      { name: "Product", schema: ProductSchema },
    ]),
  ],
  providers: [
    UserService,
    AccountService,
    OrderService,
    ProductService,
    TransactionTestService,
  ],
  exports: [
    UserService,
    AccountService,
    OrderService,
    ProductService,
    TransactionTestService,
  ],
})
export class TestModule {}

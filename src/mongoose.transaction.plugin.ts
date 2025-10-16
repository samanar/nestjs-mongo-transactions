import type { ClientSession, Query, SaveOptions } from "mongoose";
import type { Schema } from "mongoose";
import { getCurrentSession } from "./transaction.context";

function attachSessionToQuery(
  this: Query<any, any>,
  _next: (err?: any) => void
) {
  const s = getCurrentSession();
  if (s && !this.getOptions().session) {
    this.session(s as ClientSession);
  }
  _next();
}

export function mongooseTransactionPlugin(schema: Schema) {
  // Query middleware: most ops funnel through 'find', 'findOne', 'update*', etc.
  const queryOps = [
    "count",
    "countDocuments",
    "deleteMany",
    "deleteOne",
    "distinct",
    "estimatedDocumentCount",
    "find",
    "findOne",
    "findOneAndDelete",
    "findOneAndRemove",
    "findOneAndReplace",
    "findOneAndUpdate",
    "remove",
    "replaceOne",
    "update",
    "updateOne",
    "updateMany",
  ];

  for (const op of queryOps) {
    schema.pre(op as any, attachSessionToQuery);
  }

  // Aggregation
  schema.pre("aggregate", function (next) {
    const s = getCurrentSession();
    // @ts-ignore - mongoose aggregate has .session(...)
    if (s && !this.options?.session) this.session(s as ClientSession);
    next();
  });

  // Document .save()
  schema.pre("save", function (next) {
    const s = getCurrentSession();
    if (s) {
      const opts: SaveOptions = (this as any).$__.saveOptions || {};
      if (!opts.session) {
        (this as any).$session(s as ClientSession);
      }
    }
    next();
  });
}

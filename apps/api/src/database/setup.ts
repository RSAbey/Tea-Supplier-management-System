import type { Connection } from 'mongoose';
import { MODELS } from './schemas.ts';

const whole = { bsonType: ['int', 'long', 'double'], multipleOf: 1 };
const amount = { ...whole, minimum: 0 };
const nullable = (rule: { bsonType: string[] }) => ({ ...rule, bsonType: [...rule.bsonType, 'null'] });

/** A second check inside the database for the documents that decide what people are paid. */
const VALIDATORS: Record<string, object> = {
  ledgerEntries: {
    required: ['supplierId', 'factoryId', 'type', 'payableDelta', 'creditDelta', 'idempotencyKey', 'at', 'by'],
    properties: { payableDelta: whole, creditDelta: whole, idempotencyKey: { bsonType: 'string', minLength: 1 } },
  },
  deliveries: {
    required: ['supplierId', 'factoryId', 'businessDate', 'status', 'open', 'revision'],
    properties: {
      businessDate: { bsonType: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' },
      centsPerKg: nullable(amount),
      amountCents: nullable(amount),
      weights: { bsonType: ['object', 'null'], properties: { netGrams: amount, grossGrams: amount } },
    },
  },
  leafPrices: {
    required: ['factoryId', 'centsPerKg', 'validFrom', 'status'],
    properties: { centsPerKg: { ...whole, minimum: 1 } },
  },
};

/** Creates collections, validators and indexes. Safe to run again on every release. */
export async function setupDatabase(connection: Connection): Promise<void> {
  const existing = new Set((await connection.listCollections()).map((c) => c.name));
  for (const { name, schema } of MODELS) {
    const model = connection.models[name] ?? connection.model(name, schema);
    const collection = model.collection.collectionName;
    const rules = VALIDATORS[collection];
    const validator = rules ? { validator: { $jsonSchema: { bsonType: 'object', ...rules } } } : {};
    if (!existing.has(collection)) await connection.createCollection(collection, validator);
    else if (rules) await connection.db!.command({ collMod: collection, ...validator });
    await model.createIndexes();
  }
}

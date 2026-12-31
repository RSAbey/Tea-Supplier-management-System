import mongoose from 'mongoose';
import { loadConfig } from './config.ts';
import { setupDatabase } from './database/setup.ts';

const config = loadConfig();
const connection = await mongoose.createConnection(config.MONGODB_URI, { dbName: config.MONGODB_DB }).asPromise();
await setupDatabase(connection);
console.log(`Collections, validators and indexes are ready in ${config.MONGODB_DB}`);
await connection.close();

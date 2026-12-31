/** Creates the first admin. Reads the details from the environment, so they are not kept in files. */
import mongoose from 'mongoose';
import { normaliseMobile, normaliseNic } from '@tea/shared';
import { temporaryPassword } from './auth/passwords.ts';
import { loadConfig } from './config.ts';
import { setupDatabase } from './database/setup.ts';
import { nameKey } from './people/people.service.ts';

const config = loadConfig();
const { ADMIN_NAME: name, ADMIN_NIC, ADMIN_MOBILE } = process.env;
const nic = normaliseNic(ADMIN_NIC ?? '');
const mobile = normaliseMobile(ADMIN_MOBILE ?? '');
if (!name || !nic || !mobile) throw new Error('Set ADMIN_NAME, ADMIN_NIC and ADMIN_MOBILE to valid values');

const connection = await mongoose.createConnection(config.MONGODB_URI, { dbName: config.MONGODB_DB }).asPromise();
await setupDatabase(connection);
await connection.models['User']!.create({
  role: 'ADMIN',
  name,
  nameKey: nameKey(name),
  nic,
  mobile,
  factoryIds: [],
  ...(await temporaryPassword(nic)),
});
console.log('Admin created. Sign in with the mobile number, and the NIC in 12-digit or old form as password.');
await connection.close();

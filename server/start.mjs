import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express from 'express';
import { createAdminAuth } from './admin-auth.mjs';
import { createCustomerApi } from './customer-auth.mjs';
import { createPublicTournamentApi } from './tournaments.mjs';
import { createPublicVenueApi } from './venue-api.mjs';
import { createEmailSender } from './email.mjs';

export function createProductionApp({ root = process.cwd(), env = process.env, databasePath } = {}) {
  const app = express();
  app.disable('x-powered-by');
  const deliverEmail = createEmailSender({ env });
  const shared = { root, databasePath };
  const customerApi = createCustomerApi({ ...shared, env, deliverEmail });

  app.use('/api/admin', createAdminAuth({
    ...shared, credentials: env, emailSender: deliverEmail
  }));
  app.use('/api/account', customerApi);
  app.use('/api/tournaments', createPublicTournamentApi({
    ...shared, getUser: customerApi.getUser, deliverEmail
  }));
  app.use('/api/venue', createPublicVenueApi(shared));
  app.use(express.static(resolve(root, 'dist'), { index: false }));
  app.get('*', (req, res) => {
    if (req.path.startsWith('/api/')) return res.status(404).json({ error: 'API tidak ditemukan.' });
    return res.sendFile(resolve(root, 'dist/index.html'));
  });
  return app;
}

function start() {
  const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
  const env = {
    ...dotenv.config({ path: resolve(root, '.env.local'), quiet: true }).parsed,
    ...process.env
  };
  const port = Number(env.PORT || 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT harus berupa angka antara 1 dan 65535.');
  }
  const app = createProductionApp({ root, env });
  app.listen(port, '0.0.0.0', () => {
    console.log(`Badminton Hub production server berjalan di port ${port}.`);
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) start();

import path from 'node:path';
import { createApp } from './app.js';

const port = Number(process.env.PORT ?? 4000);
const dbPath =
  process.env.DB_PATH ?? path.join(process.cwd(), 'data', 'foodcourt.db');

const { app } = createApp(dbPath);

app.listen(port, () => {
  console.log(`FoodCourt API listening on http://localhost:${port}`);
});

import { createHttpApp } from './http-app.js';
import { env } from './config/env.js';

const app = await createHttpApp();
app.enableShutdownHooks();
await app.listen(env.port);

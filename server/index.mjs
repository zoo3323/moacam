import { createApplication } from './app.mjs';
const service = createApplication();
const port = Number(process.env.PORT || 8080);
const host = process.env.HOST || '127.0.0.1';
service.server.listen(port, host, () => console.log(`MoaCam ready: ${process.env.PUBLIC_URL || `http://localhost:${port}`}`));
for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, () => { service.close().then(() => process.exit(0)); });

// npm run dev: the Worker on 8787 and the website on 5173 with instant reload.
import { createServer } from 'vite';
import { startWorker } from './worker.mjs';

const worker = startWorker();
const stop = () => { worker.stop(); process.exit(); };
process.on('SIGINT', stop); process.on('SIGTERM', stop);
await worker.ready;
const site = await createServer(); await site.listen();
console.log('\n  Tejas is ready. Open this in your browser:'); site.printUrls(); console.log('  Press Ctrl+C to stop.\n');

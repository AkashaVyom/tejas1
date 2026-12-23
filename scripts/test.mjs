import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { startWorker } from './worker.mjs';

// a stand-in for the AI service, so the tests need no key
const fake = createServer((q, r) => { let b = ''; q.on('data', (d) => (b += d)); q.on('end', () => {
  const sys = JSON.parse(b).messages[0].content; const content = sys.includes('plan presentation') ? 'Sure!\n```json\n{"slides":[{"layout":"title","title":"Solar power","sub":"For class 8"},{"title":"Why","body":["Clean","Cheap"],"notes":"Say hello","evil":"<script>"},{"title":"Steps","diagram":{"kind":"process","nodes":["Sun","Panel","Home"]}}]}\n```' : sys.includes('multiple choice') ? '{"q":"What is it?","opts":["A","B","C"]}' : 'Better text';
  r.setHeader('content-type', 'application/json'); r.end(JSON.stringify({ choices: [{ message: { content } }] })); }); }).listen(8798);
const state = mkdtempSync(join(tmpdir(), 'tejas-')); const port = 8799;
const w = startWorker({ port, state, quiet: true, vars: { AI_URL: 'http://127.0.0.1:8798/', AI_MODEL: 'test' } });
let code = 1;
try { await w.ready; code = await new Promise((ok) => spawn(process.execPath, ['--test', '--test-concurrency=1', 'tests/api.test.mjs'], { stdio: 'inherit', env: { ...process.env, TEJAS: `http://127.0.0.1:${port}` } }).on('exit', ok)); if (code) console.log(w.log().slice(-3000)); } catch (e) { console.error(e); } finally { w.stop(); fake.close(); setTimeout(() => { try { rmSync(state, { recursive: true, force: true }); } catch { /* Windows may still hold it */ } process.exit(code ?? 1); }, 800); }

// Starts the Worker on this computer. Cloudflare's own AI needs a login, so it is left out unless AI=1 is set.
import { spawn, execSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';

export function startWorker({ port = 8787, state = '.wrangler/state', vars = {}, quiet = false } = {}) {
  mkdirSync('dist', { recursive: true }); mkdirSync('.wrangler', { recursive: true });
  if (!existsSync('dist/index.html')) writeFileSync('dist/index.html', '<!doctype html><title>Tejas</title>Run npm run build first.');
  let config = 'wrangler.jsonc';
  if (!process.env.AI) {
    const c = JSON.parse(readFileSync(config, 'utf8').replace(/^\s*\/\/.*$/gm, ''));
    delete c.ai; delete c.$schema; c.main = `../${c.main}`; c.assets.directory = '../dist';
    writeFileSync((config = '.wrangler/local.json'), JSON.stringify(c));
  }
  const args = ['node_modules/wrangler/bin/wrangler.js', 'dev', '-c', config, '--port', String(port), '--ip', '127.0.0.1', '--persist-to', state, '--show-interactive-dev-session=false', ...Object.entries(vars).flatMap(([k, v]) => ['--var', `${k}:${v}`])];
  if (existsSync('.dev.vars')) args.push('--env-file', '.dev.vars');
  const p = spawn(process.execPath, args, { stdio: quiet ? 'pipe' : 'inherit', env: { ...process.env, WRANGLER_SEND_METRICS: 'false' } });
  let log = ''; if (quiet) for (const s of [p.stdout, p.stderr]) s.on('data', (d) => (log += d));
  const ready = (async () => { for (let i = 0; i < 240; i++) { try { if ((await fetch(`http://127.0.0.1:${port}/api/health`)).ok) return; } catch { /* not yet */ } if (p.exitCode !== null) break; await new Promise((r) => setTimeout(r, 250)); } throw new Error(`The Worker did not start.\n${log}`); })();
  return { ready, log: () => log, stop: () => { if (process.platform === 'win32') { try { execSync(`taskkill /pid ${p.pid} /T /F`, { stdio: 'ignore' }); } catch { /* gone */ } } else p.kill('SIGTERM'); } };
}

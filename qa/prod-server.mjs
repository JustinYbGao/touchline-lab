// Starts the BUILT production server (dist-server + dist) as a child process on a random loopback port, with fake or supplied settings, and stops it again.
import { spawn } from 'node:child_process';
import net from 'node:net';
import fs from 'node:fs';

export const freePort = () => new Promise(resolve => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); }); });
export const portOpen = port => new Promise(resolve => { const s = net.connect(port, '127.0.0.1'); s.once('connect', () => { s.destroy(); resolve(true); }); s.once('error', () => resolve(false)); });

/** `cwd` lets a script run a build made elsewhere (for example the reduced build context) instead of this checkout's dist. */
export async function startBuiltServer({ env = {}, key = 'sk-smoke-test-not-a-real-key', password = 'smoke-test-password', user = 'coach', cwd = process.cwd() } = {}) {
  if (!fs.existsSync(`${cwd}/dist-server/production.js`) || !fs.existsSync(`${cwd}/dist/index.html`)) throw new Error('Run npm run build && npm run build:server first.');
  const port = await freePort();
  const origin = `http://127.0.0.1:${port}`;
  const settings = { PATH: process.env.PATH, PORT: String(port), HOST: '127.0.0.1', DEEPSEEK_API_KEY: key, ALLOWED_ORIGINS: origin, ALLOW_INSECURE_ORIGINS: '1',
    BASIC_AUTH_USER: user, BASIC_AUTH_PASSWORD: password, DIST_DIR: `${cwd}/dist`, ...env };
  const child = spawn('node', ['dist-server/production.js'], { cwd, env: settings, stdio: ['ignore', 'pipe', 'pipe'] });
  const logs = []; child.stdout.on('data', data => logs.push(String(data))); child.stderr.on('data', data => logs.push(String(data)));
  const exited = new Promise(resolve => child.once('exit', code => resolve(code)));
  for (let i = 0; i < 50 && !(await fetch(origin + '/healthz').then(r => r.ok).catch(() => false)); i++) await new Promise(r => setTimeout(r, 200));
  return { port, origin, logs, async stop() {
    child.kill('SIGTERM');
    const code = await Promise.race([exited, new Promise(resolve => setTimeout(() => resolve('timeout'), 8000))]);
    if (code === 'timeout') { child.kill('SIGKILL'); await exited; }
    return code;
  } };
}

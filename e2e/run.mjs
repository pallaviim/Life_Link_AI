// Starts an isolated LifeLink stack (API on 4100 with the lifelink_e2e database, Vite on 5301),
// runs the browser checks in full.spec.mjs, then stops everything and drops the test database.
// Your normal dev servers (4000/5173) and your real `lifelink` database are never touched.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TEST_DB = 'mongodb://127.0.0.1:27017/lifelink_e2e';
const API = 'http://localhost:4100', WEB = 'http://localhost:5301';
const shots = path.join(root, 'e2e', 'screenshots', `run-${new Date().toISOString().replace(/[:.]/g, '-')}`);
const mongoose = createRequire(path.join(root, 'server', 'package.json'))('mongoose');

async function dropTestDb() { const c = await mongoose.createConnection(TEST_DB, { serverSelectionTimeoutMS: 4000 }).asPromise(); await c.dropDatabase(); await c.close(); }
async function waitFor(url, label) { for (let i = 0; i < 60; i++) { try { if ((await fetch(url)).ok) return; } catch {} await new Promise(r => setTimeout(r, 500)); } throw new Error(`${label} did not start (${url})`); }

const children = [];
function start(cmd, args, cwd, env = {}) { const p = spawn(cmd, args, { cwd, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] }); let log = ''; p.stdout.on('data', d => log += d); p.stderr.on('data', d => log += d); p.log = () => log; children.push(p); return p; }
function stopAll() { for (const p of children) if (p.exitCode === null) p.kill(); }
process.on('SIGINT', () => { stopAll(); process.exit(130); });

let code = 1;
try {
  try { await dropTestDb(); } catch (e) { throw new Error(`MongoDB must be running on 127.0.0.1:27017 (${e.message})`); }
  mkdirSync(shots, { recursive: true });
  const api = start(process.execPath, ['src/index.js'], path.join(root, 'server'), { PORT: '4100', MONGODB_URI: TEST_DB, DEMO_MODE: 'true', CORS_ORIGINS: WEB, ESCALATION_POLL_MS: '1000', ESCALATION_INTERVALS_SECONDS: '2,2,2,2' });
  await waitFor(`${API}/api/health`, 'Test API');
  const web = start(process.execPath, ['node_modules/vite/bin/vite.js', '--config', 'vite.e2e.config.js'], path.join(root, 'client'));
  await waitFor(WEB, 'Vite test server');
  console.log('Test stack ready (API :4100, web :5301). Running browser checks…\n');
  const test = spawn(process.execPath, [path.join(root, 'e2e', 'full.spec.mjs'), shots, WEB], { stdio: 'inherit' });
  code = await new Promise(r => test.on('exit', r));
  if (code !== 0) console.log(`\nScreenshots: ${shots}\nAPI log tail:\n${api.log().split('\n').slice(-15).join('\n')}`);
} catch (e) { console.error('E2E run failed:', e.message); code = 1; }
finally { stopAll(); try { await dropTestDb(); } catch {} }
process.exit(code);

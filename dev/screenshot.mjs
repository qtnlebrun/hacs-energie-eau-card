// Renders dev/index.html for each scenario and saves screenshots (node dev/screenshot.mjs).
import { createRequire } from 'node:module';
// Playwright is not a dependency: install it globally and run with NODE_PATH pointing to it.
const { chromium } = createRequire(import.meta.url)('playwright');
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript' };
const server = createServer(async (req, res) => {
  const path = normalize(join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname)));
  if (!path.startsWith(root)) return res.writeHead(403).end();
  try {
    res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' });
    res.end(await readFile(path));
  } catch {
    res.writeHead(404).end();
  }
}).listen(0);
const port = server.address().port;
const out = join(root, 'dev/screenshots');
await mkdir(out, { recursive: true });

const browser = await chromium.launch();
const shots = [
  ['real', 720, false], ['sunny', 720, false], ['nosolar', 720, false],
  ['sunny', 720, true], ['real', 380, false], ['sunny', 540, true],
  ['week', 720, false], ['week', 720, true], ['week', 380, false],
  ['sunny', 720, false, 440], ['sunny', 720, false, 568], ['real', 380, false, 568],
];
for (const [s, w, dark, h = 376] of shots) {
  const page = await browser.newPage({ viewport: { width: w + 48, height: h + 80 }, deviceScaleFactor: 2 });
  page.on('console', (m) => m.type() === 'error' && console.error(s, m.text()));
  page.on('pageerror', (e) => console.error(s, e.message));
  await page.goto(`http://localhost:${port}/dev/index.html?s=${s}&w=${w}&h=${h}${dark ? '&dark=1' : ''}`);
  await page.waitForTimeout(400);
  const file = join(out, `${s}-${w}${h !== 376 ? `x${h}` : ''}${dark ? '-dark' : ''}.png`);
  await page.locator('#wrap').screenshot({ path: file });
  console.log(file);
  await page.close();
}
await browser.close();
server.close();

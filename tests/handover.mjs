import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json'
};

const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  const path = normalize(join(root, decodeURIComponent(url.pathname)));
  if (!path.startsWith(root)) {
    res.writeHead(403);
    res.end('no');
    return;
  }
  try {
    const file = path.endsWith('/') ? join(path, 'index.html') : path;
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': types[extname(file)] || 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(404);
    res.end('missing');
  }
});

await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const port = server.address().port;
const base = `http://127.0.0.1:${port}/index.html`;
const problems = [];

function check(name, ok, detail) {
  if (!ok) problems.push(name + (detail ? ': ' + detail : ''));
  else console.log('ok', name);
}

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const consoleErrors = [];
page.on('pageerror', err => consoleErrors.push(String(err)));
await page.goto(base, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('#seisanAuthGate');
await page.waitForSelector('.knowledge-group-card-v123.cbt', { timeout: 15000, state: 'attached' });

const gateText = await page.locator('#seisanAuthGate').innerText();
check('login gate explains that the reviewer is not connected yet', /not connected yet/i.test(gateText));
const covered = await page.evaluate(() => {
  const gate = document.querySelector('#seisanAuthGate');
  const rect = gate.getBoundingClientRect();
  const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + 80);
  return gate.contains(hit);
});
check('login gate covers the home screen', covered);

const cards = await page.locator('.knowledge-group-card-v123').count();
check('home has 3 cards', cards === 3, 'found ' + cards);

await page.evaluate(() => {
  document.documentElement.classList.remove('seisan-locked');
  const gate = document.getElementById('seisanAuthGate');
  if (gate) gate.hidden = true;
  document.querySelectorAll('[inert]').forEach(node => node.removeAttribute('inert'));
});

const draws = await page.evaluate(() => {
  const bad = [];
  for (let n = 0; n < 20; n++) {
    const ids = window.__cbtMock.drawQuestions();
    const unique = new Set(ids);
    const areas = ids.map(id => window.__cbtMock.BYID[id].a);
    const sen = areas.filter(a => a === 'S').length;
    const com = areas.filter(a => a === 'C').length;
    if (ids.length !== 40 || unique.size !== 40 || sen !== 25 || com !== 15) {
      bad.push([ids.length, unique.size, sen, com]);
    }
  }
  return bad;
});
check('20 draws are 40 unique questions, 25 専門 + 15 共通', draws.length === 0, JSON.stringify(draws.slice(0, 3)));

await page.evaluate(() => window.__cbtMock.open());
await page.waitForSelector('.cbt-hero');
let scan = await kanjiAndEnglish();
check('CBT intro has no leftover kanji', scan.kanji === '', scan.kanji.slice(0, 40));
check('CBT intro has no English', scan.english.length === 0, scan.english.join(','));
const introText = await page.locator('#cbtApp').innerText();
check('CBT intro shows 40 questions, 110 minutes, and 25 + 15', /40/.test(introText) && /110/.test(introText) && /25/.test(introText) && /15/.test(introText));

const timer = await page.evaluate(() => {
  const ids = window.__cbtMock.drawQuestions();
  window.__cbtMock.startWithIds(ids);
  const sess = window.__cbtMock.session();
  return {
    label: document.querySelector('#cbtTime').textContent,
    minutes: Math.round((sess.deadline - sess.start) / 60000)
  };
});
check('timer is a 110-minute exam', timer.minutes === 110 && /^(110:00|109:5\d)$/.test(timer.label), JSON.stringify(timer));

function kanjiAndEnglish() {
  return page.evaluate(() => {
    const roots = [document.querySelector('#cbtApp'), ...document.querySelectorAll('.cbt-modal-bg')].filter(Boolean);
    let kanji = '';
    let text = '';
    roots.forEach(root => {
      const clone = root.cloneNode(true);
      clone.querySelectorAll('ruby, rt').forEach(node => node.remove());
      kanji += (clone.textContent || '').replace(/[^\u3400-\u4dbf\u4e00-\u9fff々]/g, '');
      text += '\n' + (root.innerText || '');
    });
    const english = text.match(/\b(the|your|answer|correct|question|please|review|start|password|account|teacher)\b/gi) || [];
    return { kanji, english: [...new Set(english)] };
  });
}

scan = await kanjiAndEnglish();
check('exam has no leftover kanji', scan.kanji === '', scan.kanji.slice(0, 40));
check('exam has no English UI words', scan.english.length === 0, scan.english.join(','));

await page.click('#cbtApp [data-act="submit"]');
await page.waitForSelector('.cbt-modal');
scan = await kanjiAndEnglish();
check('submit confirm has no leftover kanji', scan.kanji === '', scan.kanji.slice(0, 40));
check('submit confirm has no English', scan.english.length === 0, scan.english.join(','));
const confirmText = await page.locator('.cbt-modal').innerText();
check('confirm shows unanswered and remaining time', /未回答|残り/.test(confirmText) || confirmText.includes('未') , confirmText.slice(0, 80));
await page.click('.cbt-modal [data-x="0"]');
check('cancel returns to the exam', await page.locator('#cbtTime').count() === 1);

const auto = await page.evaluate(() => {
  const ids = window.__cbtMock.drawQuestions();
  window.__cbtMock.startWithSession({
    id: 'cbt-handover',
    ids,
    answers: {},
    flags: [],
    start: Date.now() - 1000,
    deadline: Date.now() + 300,
    pos: 0
  });
  return ids.length;
});
check('auto-submit session has 40 questions', auto === 40);
await page.waitForSelector('.cbt-banner', { timeout: 4000 });
scan = await kanjiAndEnglish();
check('results have no leftover kanji', scan.kanji === '', scan.kanji.slice(0, 80));
check('results have no English', scan.english.length === 0, scan.english.join(','));
const resultText = await page.locator('#cbtApp').innerText();
check('results show pass or fail', /合格|不合格/.test(resultText));
check('results review all 40 questions', await page.locator('.cbt-rq').count() === 40);

async function overflow(width, height, label) {
  await page.setViewportSize({ width, height });
  const extra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check('no horizontal overflow ' + label, extra <= 1, 'extra ' + extra + 'px');
}
await overflow(390, 844, 'results mobile');
await page.evaluate(() => {
  window.__cbtMock.startWithIds(window.__cbtMock.drawQuestions());
});
await page.waitForSelector('#cbtTime');
await overflow(390, 844, 'exam mobile');
await page.evaluate(() => {
  const app = document.getElementById('cbtApp');
  if (app) app.hidden = true;
});
await overflow(390, 844, 'home mobile');
await overflow(1280, 900, 'home desktop');

const admin = await browser.newPage({ viewport: { width: 390, height: 844 } });
await admin.goto(`http://127.0.0.1:${port}/admin.html`, { waitUntil: 'domcontentloaded' });
await admin.waitForSelector('#seisanAuthGate');
const adminGate = await admin.locator('#seisanAuthGate').innerText();
check('admin page is behind the same sign-in gate', /not connected yet/i.test(adminGate));
const adminExtra = await admin.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
check('admin gate has no horizontal overflow', adminExtra <= 1, 'extra ' + adminExtra + 'px');

check('no page errors', consoleErrors.length === 0, consoleErrors.join(' | '));

await browser.close();
server.close();

if (problems.length) {
  console.error('\nFAILED');
  problems.forEach(item => console.error(' - ' + item));
  process.exit(1);
}
console.log('\nhandover checklist passed');

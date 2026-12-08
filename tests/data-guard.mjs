import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');

function extract(marker) {
  const start = html.indexOf(marker);
  assert.notEqual(start, -1, marker);
  let i = start + marker.length;
  assert.equal(html[i], '{');
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (; i < html.length; i++) {
    const ch = html[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return html.slice(start + marker.length, i + 1);
    }
  }
  throw new Error('unterminated ' + marker);
}

function sha(text) {
  return crypto.createHash('sha256').update(text).digest('hex');
}

const senmon = extract('const SENMON_DATA=');
const common = extract('const COMMON_DATA=');
assert.equal(sha(senmon), '71c1c6a3a39a531565971ea7cfed7face2a89d39e66aa0b4345b2aab91099a7e');
assert.equal(sha(common), '4e014c168e25eb3c364ed866bee4a6df7272c1b6d567e4f543cc096af06f553d');

const senmonData = JSON.parse(senmon);
const commonData = JSON.parse(common);
assert.equal(senmonData.questions.length, 157);
assert.equal(commonData.questions.length, 141);
assert.equal(senmonData.questions.find(q => q.id === 153).correct, 'ウ');
assert.equal(senmonData.questions.find(q => q.id === 1).correct, 'ウ');

console.log('quiz data unchanged');

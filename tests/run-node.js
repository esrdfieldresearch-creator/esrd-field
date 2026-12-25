// รันชุดทดสอบใน Node.js:  node tests/run-node.js   (ไม่จำเป็นสำหรับการใช้งานจริง)
const crypto = require('crypto');
const path = require('path');
const ESRDCore = require(path.join(__dirname, '../js/core.js'));
const MemoryStore = require(path.join(__dirname, '../js/memory-store.js'));
const Tests = require(path.join(__dirname, 'core-tests.js'));

const files = {};
const platform = {
  now: () => Date.now(),
  uuid: () => crypto.randomUUID(),
  randomHex: (n) => crypto.randomBytes(n).toString('hex'),
  hmacHex: (k, m) => crypto.createHmac('sha256', String(k)).update(String(m), 'utf8').digest('hex'),
  secret: (n) => ({ TOKEN_SECRET: 'test-token-secret', PEPPER: 'test-pepper' })[n] || '',
  withLock: (fn) => fn(),
  saveFile: (meta, b64) => { const id = 'drive-' + meta.id; files[id] = { mime: meta.mime, data: b64 }; return id; },
  readFile: (id) => files[id]
};

const t0 = Date.now();
const results = Tests.run(ESRDCore, MemoryStore, platform);
let fail = 0;
results.forEach((r) => {
  console.log((r.ok ? '  ✓ ' : '  ✗ ') + r.name + (r.ok ? '' : '\n      → ' + r.error));
  if (!r.ok) fail++;
});
console.log(`\n${results.length - fail}/${results.length} ผ่าน (${Date.now() - t0} ms)`);
process.exit(fail ? 1 : 0);

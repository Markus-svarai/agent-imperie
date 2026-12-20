const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const test = require("node:test");
const { runInNewContext } = require("node:vm");
const ts = require("typescript");

const source = readFileSync(join(__dirname, "../src/lib/dashboard/refresh.ts"), "utf8");
const code = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const exportsObject = {};
runInNewContext(code, { exports: exportsObject, AbortController, setTimeout, clearTimeout });
const { createDashboardRefresh } = exportsObject;

const flush = () => new Promise((resolve) => setImmediate(resolve));

function setup(refresh = async () => {}) {
  const pending = new Map();
  const signals = [];
  let id = 0;
  let visible = true;
  const polling = createDashboardRefresh({
    refresh(signal) {
      signals.push(signal);
      return refresh(signal);
    },
    isVisible: () => visible,
    schedule(callback, delay) {
      assert.equal(delay, 30_000);
      pending.set(++id, callback);
      return id;
    },
    cancel(timer) { pending.delete(timer); },
  });
  return {
    polling, signals, pending,
    async setVisible(next) {
      visible = next;
      polling.visibilityChanged();
      await flush();
    },
    async tick() {
      for (const [id, callback] of [...pending]) {
        pending.delete(id);
        callback();
      }
      await flush();
    },
  };
}

test("hidden tabs make no refreshes; returning fetches immediately", async () => {
  const h = setup();
  await h.setVisible(false);
  await h.polling.refreshNow();
  assert.equal(h.signals.length, 0);
  await h.setVisible(true);
  assert.equal(h.signals.length, 1);
  await h.tick();
  assert.equal(h.signals.length, 2);
  await h.setVisible(false);
  assert.equal(h.pending.size, 0);
  for (let i = 0; i < 120; i++) await h.tick();
  assert.equal(h.signals.length, 2);
  await h.setVisible(true);
  assert.equal(h.signals.length, 3);
});

test("slow requests do not overlap automatic or manual refreshes", async () => {
  let finish;
  const h = setup(() => new Promise((resolve) => { finish = resolve; }));
  const first = h.polling.refreshNow();
  await h.polling.refreshNow();
  await h.setVisible(false);
  await h.setVisible(true);
  assert.equal(h.signals.length, 1);
  assert.equal(h.pending.size, 0);
  finish();
  await first;
  assert.equal(h.pending.size, 1);
});

test("failed requests schedule a retry, not a rapid loop", async () => {
  let attempt = 0;
  const h = setup(async () => {
    if (++attempt === 1) throw new Error("offline");
  });
  await assert.rejects(h.polling.refreshNow(), /offline/);
  assert.equal(h.pending.size, 1);
  await h.tick();
  assert.equal(h.signals.length, 2);
});

test("leaving the dashboard aborts the active request and clears timers", async () => {
  const h = setup((signal) => new Promise((resolve) => {
    signal.addEventListener("abort", resolve, { once: true });
  }));
  const first = h.polling.refreshNow();
  h.polling.stop();
  await first;
  assert.equal(h.signals[0].aborted, true);
  assert.equal(h.pending.size, 0);
  await h.polling.refreshNow();
  assert.equal(h.signals.length, 1);
});

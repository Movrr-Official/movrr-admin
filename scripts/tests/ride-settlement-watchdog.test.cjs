const test = require("node:test"),
  assert = require("node:assert/strict");
const { check } = require("../ride-settlement-independent-watchdog.cjs");
const env = {
  RIDE_OPS_WATCHDOG_ENABLED: "true",
  MOVRR_ADMIN_ORIGIN: "https://synthetic.example.invalid",
  RIDE_SETTLEMENT_WATCHDOG_TOKEN: "synthetic-only-token-at-least-32-characters",
};
test("watchdog defaults disabled and makes no requests", async () => {
  assert.deepEqual(
    await check({}, () => {
      throw Error("must not call");
    }),
    { enabled: false },
  );
});
test("watchdog rejects unsafe origins before exposing credentials", async () => {
  for (const origin of [
    "http://unsafe.invalid",
    "https://user:secret@unsafe.invalid",
    "https://unsafe.invalid/path",
    "https://unsafe.invalid/?x=1",
  ])
    await assert.rejects(
      () =>
        check({ ...env, MOVRR_ADMIN_ORIGIN: origin }, () => {
          throw Error("must not call");
        }),
      /watchdog_origin/,
    );
});
test("separately scheduled watchdog only invokes monitor with bounded retries", async () => {
  let calls = 0;
  const result = await check(env, async (url, options) => {
    assert.equal(url.pathname, "/api/internal/ride-settlement-watchdog");
    assert.equal(options.method, "POST");
    calls++;
    return calls < 3
      ? { status: 503, ok: false }
      : { status: 200, ok: true, json: async () => ({ enabled: true }) };
  });
  assert.equal(result.attempt, 3);
  assert.equal(calls, 3);
});
test("disabled monitor and authentication failures fail closed", async () => {
  for (const response of [
    { status: 401, ok: false },
    { status: 200, ok: true, json: async () => ({ enabled: false }) },
  ]) {
    let calls = 0;
    await assert.rejects(
      () =>
        check(env, async () => {
          calls++;
          return response;
        }),
      /watchdog_/,
    );
    assert.equal(calls, 1);
  }
});
test("transport errors suppress private details after bounded retries", async () => {
  let calls = 0;
  await assert.rejects(
    () =>
      check(env, async () => {
        calls++;
        throw Error("private SQL password GPS");
      }),
    /^Error: watchdog_transport_failed$/,
  );
  assert.equal(calls, 3);
});
test("402 fails immediately and the next scheduled check remains independent", async () => {
  let calls = 0;
  const send = async () => {
    calls++;
    return { status: 402, ok: false };
  };
  for (let run = 0; run < 2; run++)
    await assert.rejects(
      () => check(env, send),
      /^Error: watchdog_payment_required$/,
    );
  assert.equal(calls, 2);
});
test("redirects and other permanent client failures are not retried", async () => {
  for (const status of [302, 400, 404]) {
    let calls = 0;
    await assert.rejects(
      () =>
        check(env, async (_url, options) => {
          calls++;
          assert.equal(options.redirect, "manual");
          return { status, ok: false };
        }),
      /^Error: watchdog_monitor_rejected$/,
    );
    assert.equal(calls, 1);
  }
});
test("transient retries are sequential and never forward credentials on redirects", async () => {
  let calls = 0,
    active = 0,
    maxActive = 0;
  await assert.rejects(
    () =>
      check(env, async (_url, options) => {
        assert.equal(options.redirect, "manual");
        assert.equal(options.method, "POST");
        assert.match(options.headers.authorization, /^Bearer /);
        calls++;
        active++;
        maxActive = Math.max(maxActive, active);
        await new Promise((resolve) => setTimeout(resolve, 5));
        active--;
        return { status: 503, ok: false };
      }),
    /^Error: watchdog_monitor_unavailable$/,
  );
  assert.equal(calls, 3);
  assert.equal(maxActive, 1);
});
test("402 is logged as a sanitized failure and escalated by the scheduled handler", async () => {
  const worker = (await import("../../operations/ride-watchdog/src/index.mjs"))
    .default;
  const originalFetch = global.fetch,
    originalError = console.error;
  const logs = [];
  let calls = 0;
  try {
    global.fetch = async () => {
      calls++;
      return { status: 402, ok: false };
    };
    console.error = (entry) => logs.push(JSON.parse(entry));
    await assert.rejects(
      () => worker.scheduled({}, env),
      /^Error: movrr_watchdog_failed$/,
    );
    assert.equal(calls, 1);
    assert.deepEqual(logs, [
      {
        event: "movrr_watchdog_failed",
        category: "watchdog_payment_required",
        privateDetailsSuppressed: true,
      },
    ]);
  } finally {
    global.fetch = originalFetch;
    console.error = originalError;
  }
});

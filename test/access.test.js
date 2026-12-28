// Checks that every endpoint refuses callers it doesn't know, and that checkAvailability works.
// Run it after you add a route.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';

// Made-up settings, set before the server loads, so the tests never use the ones in .env.
Object.assign(process.env, {
  PORT: '0', // Any free port
  ULTRAVOX_API_KEY: 'test',
  CALCOM_API_KEY: 'test',
  CALCOM_EVENT_TYPE_ID: '1',
  TWILIO_ACCOUNT_SID: 'ACtest',
  TWILIO_AUTH_TOKEN: 'test',
  TOOLS_BASE_URL: 'https://example.com',
  TOOLS_SECRET: 's'.repeat(16)
});
const { server } = await import('../index.js');
const { router: twilioRoutes } = await import('../routes/twilio.js');
const { router: calRoutes } = await import('../routes/cal.js');
after(() => server.close());

async function getStatus(method, path, headers = {}) {
  const response = await fetch(`http://localhost:${server.address().port}${path}`, {
    method,
    headers,
    signal: AbortSignal.timeout(5_000)
  });
  return response.status;
}

for (const [prefix, router] of [['/twilio', twilioRoutes], ['/cal', calRoutes]]) {
  for (const { route } of router.stack.filter((layer) => layer.route)) {
    const path = prefix + route.path;
    for (const method of Object.keys(route.methods).map((name) => name.toUpperCase())) {
      if (path === '/twilio/incoming') {
        test(`${method} ${path} needs Twilio's signature`, async () => {
          assert.equal(await getStatus(method, path), 400);
          assert.equal(await getStatus(method, path, { 'X-Twilio-Signature': 'wrong' }), 403);
        });
      } else {
        test(`${method} ${path} needs TOOLS_SECRET`, async () => {
          assert.equal(await getStatus(method, path), 401);
          assert.equal(await getStatus(method, path, { Authorization: 'Bearer wrong' }), 401);
        });
      }
    }
  }
}

test('TOOLS_SECRET gives access', async () => {
  const headers = { Authorization: `Bearer ${process.env.TOOLS_SECRET}` };
  assert.equal(await getStatus('GET', '/twilio/active-calls', headers), 200);
  assert.equal(await getStatus('POST', '/cal/rescheduleLesson', headers), 200);
});

test('checkAvailability returns the free times', async (t) => {
  const slot = { time: '2030-01-07T15:30:00.000Z' };
  const realFetch = globalThis.fetch;
  t.mock.method(globalThis, 'fetch', (url, options) =>
    String(url).startsWith('https://api.cal.com/')
      ? Response.json({
          status: 'success',
          data: {
            slots: {
              '2030-01-01': [{ time: '2030-01-01T15:30:00.000Z', away: true }], // A public holiday
              '2030-01-07': [slot]
            }
          }
        })
      : realFetch(url, options)
  );
  const response = await fetch(`http://localhost:${server.address().port}/cal/checkAvailability`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.TOOLS_SECRET}` },
    signal: AbortSignal.timeout(5_000)
  });
  assert.deepEqual(await response.json(), { success: true, availability: { slots: [slot] } });
});

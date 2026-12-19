import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';

process.env.MONGO_URI ??= 'mongodb://127.0.0.1:27017/hospital_management_test';
process.env.JWT_SECRET ??= 'test-only-secret-that-is-long-enough-for-the-api';

const { default: app } = await import('../src/app.js');

test('health endpoint reports unavailable database and includes a request id', async (t) => {
  const server = app.listen(0);
  await once(server, 'listening');
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));

  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/health`);
  const body = await response.json();
  assert.equal(response.status, 503);
  assert.equal(body.data.status, 'starting');
  assert.equal(response.headers.get('x-request-id'), body.data.requestId);
});

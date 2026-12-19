'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../src/app');
const { handler } = require('../src/lambda');

function listen() {
  return new Promise((resolve) => {
    const server = createApp().listen(0, () => resolve(server));
  });
}

test('GET /health returns ok', async () => {
  const server = await listen();
  try {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/health`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.ok, true);
    assert.equal(body.service, 'fasalsaathi-api');
  } finally {
    server.close();
  }
});

test('unknown route returns JSON 404', async () => {
  const server = await listen();
  try {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/nope`);
    assert.equal(res.status, 404);
    assert.deepEqual(await res.json(), { error: 'Not found' });
  } finally {
    server.close();
  }
});

test('Lambda handler answers an API Gateway HTTP API (v2) event', async () => {
  const event = {
    version: '2.0',
    routeKey: 'ANY /{proxy+}',
    rawPath: '/health',
    rawQueryString: '',
    headers: { host: 'example.execute-api.us-east-1.amazonaws.com' },
    requestContext: { http: { method: 'GET', path: '/health', sourceIp: '127.0.0.1' } },
    isBase64Encoded: false,
  };
  const out = await handler(event, {});
  assert.equal(out.statusCode, 200);
  assert.equal(JSON.parse(out.body).ok, true);
});

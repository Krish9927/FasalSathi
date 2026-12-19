/**
 * Tests for POST /advise
 *
 * Mocking strategy: bedrock.js exports a plain `bedrock` object whose
 * `.getAdvice` property the route calls. Tests simply reassign that
 * property — no Object.defineProperty, no ESM namespace fighting.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { buildPrompt, bedrock } from '../src/bedrock.js';

// --- Helpers -----------------------------------------------------------------

function listen(app) {
  return new Promise((resolve) => {
    const server = app.listen(0, () => resolve(server));
  });
}

async function post(server, path, body) {
  const res = await fetch(
    `http://127.0.0.1:${server.address().port}${path}`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }
  );
  return { status: res.status, body: await res.json() };
}

function stubAdvice(fn) {
  const original = bedrock.getAdvice;
  bedrock.getAdvice = fn;
  return () => { bedrock.getAdvice = original; };
}

// --- buildPrompt unit tests (no HTTP, no AWS) ---------------------------------

test('buildPrompt includes crop and safety note', () => {
  const { system, userMessage, safetyNote } = buildPrompt({
    question: 'gehun peeli ho rahi hai',
    crop: 'gehun',
    language: 'hindi',
  });
  assert.ok(system.includes('Hindi'), 'system prompt should mention Hindi');
  assert.ok(userMessage.includes('gehun'), 'userMessage should include crop');
  assert.ok(userMessage.includes('gehun peeli ho rahi hai'), 'userMessage should include question');
  assert.ok(safetyNote.includes('Krishi Vigyan Kendra'), 'safetyNote should mention KVK');
});

test('buildPrompt falls back to hindi for unknown language', () => {
  const { safetyNote } = buildPrompt({ question: 'test', language: 'klingon' });
  assert.ok(safetyNote.includes('Krishi Vigyan Kendra'));
});

test('buildPrompt includes weather and soil when provided', () => {
  const { userMessage } = buildPrompt({
    question: 'kya khaad doon?',
    language: 'english',
    weather: 'rain expected tomorrow',
    soil: 'sandy loam, N:40',
  });
  assert.ok(userMessage.includes('rain expected tomorrow'));
  assert.ok(userMessage.includes('sandy loam'));
});

// --- POST /advise HTTP tests (Bedrock mocked) ---------------------------------

test('POST /advise returns advice for valid hindi request', async () => {
  const restore = stubAdvice(async () => ({
    advice: 'Gehun ko paani dena band karo.',
    safetyNote: '⚠️ Koi bhi dawai istemal karne se pehle salah lo.',
  }));

  const server = await listen(createApp());
  try {
    const { status, body } = await post(server, '/advise', {
      question: 'meri gehun ki fasal peeli ho rahi hai',
      language: 'hindi',
      crop: 'gehun',
    });
    assert.equal(status, 200);
    assert.equal(body.language, 'hindi');
    assert.ok(typeof body.advice === 'string' && body.advice.length > 0);
    assert.ok(typeof body.safetyNote === 'string' && body.safetyNote.length > 0);
  } finally {
    server.close();
    restore();
  }
});

test('POST /advise returns advice for english request with optional fields', async () => {
  const restore = stubAdvice(async () => ({
    advice: 'Apply urea at 50 kg/acre.',
    safetyNote: '⚠️ Consult your KVK before applying chemicals.',
  }));

  const server = await listen(createApp());
  try {
    const { status, body } = await post(server, '/advise', {
      question: 'how much fertiliser for wheat?',
      language: 'english',
      crop: 'wheat',
      weather: 'sunny, 32°C',
      soil: 'clay loam',
    });
    assert.equal(status, 200);
    assert.equal(body.language, 'english');
    assert.ok(body.advice.includes('urea'));
  } finally {
    server.close();
    restore();
  }
});

test('POST /advise 400 when question is missing', async () => {
  const server = await listen(createApp());
  try {
    const { status, body } = await post(server, '/advise', { language: 'hindi' });
    assert.equal(status, 400);
    assert.ok(body.error.toLowerCase().includes('question'));
  } finally {
    server.close();
  }
});

test('POST /advise 400 when question is empty string', async () => {
  const server = await listen(createApp());
  try {
    const { status, body } = await post(server, '/advise', {
      question: '   ',
      language: 'hindi',
    });
    assert.equal(status, 400);
    assert.ok(body.error.toLowerCase().includes('question'));
  } finally {
    server.close();
  }
});

test('POST /advise 400 when question exceeds 1000 chars', async () => {
  const server = await listen(createApp());
  try {
    const { status, body } = await post(server, '/advise', {
      question: 'a'.repeat(1001),
      language: 'hindi',
    });
    assert.equal(status, 400);
    assert.ok(body.error.includes('1000'));
  } finally {
    server.close();
  }
});

test('POST /advise 400 for invalid language', async () => {
  const server = await listen(createApp());
  try {
    const { status, body } = await post(server, '/advise', {
      question: 'valid question',
      language: 'french',
    });
    assert.equal(status, 400);
    assert.ok(body.error.toLowerCase().includes('language'));
  } finally {
    server.close();
  }
});

test('POST /advise 502 when Bedrock throws', async () => {
  const bedrockErr = new Error('ThrottlingException');
  bedrockErr.$metadata = { httpStatusCode: 429 };
  const restore = stubAdvice(async () => { throw bedrockErr; });

  const server = await listen(createApp());
  try {
    const { status, body } = await post(server, '/advise', {
      question: 'valid question',
      language: 'punjabi',
    });
    assert.equal(status, 502);
    assert.ok(body.error.toLowerCase().includes('ai service'));
  } finally {
    server.close();
    restore();
  }
});

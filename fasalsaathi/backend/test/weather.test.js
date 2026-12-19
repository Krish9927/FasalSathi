/**
 * Tests for weather.js and the weather integration in POST /advise
 *
 * Mocking strategy:
 *   buildAlerts() and formatWeatherSummary() are pure functions → tested directly.
 *   getWeather() calls weatherFetcher.fetch → we reassign weatherFetcher.fetch
 *   the same way tests patch bedrock.getAdvice (plain object property swap).
 *   POST /advise tests stub both weatherFetcher.fetch AND bedrock.getAdvice.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildAlerts,
  formatWeatherSummary,
  getWeather,
  weatherFetcher,
} from '../src/weather.js';
import { bedrock } from '../src/bedrock.js';
import { createApp } from '../src/app.js';

// ---------- Helpers ----------------------------------------------------------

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

function stubFetcher(fn) {
  const original = weatherFetcher.fetch;
  weatherFetcher.fetch = fn;
  return () => { weatherFetcher.fetch = original; };
}

function stubAdvice(fn) {
  const original = bedrock.getAdvice;
  bedrock.getAdvice = fn;
  return () => { bedrock.getAdvice = original; };
}

// Minimal Open-Meteo daily payload covering 5 days
function makeDailyFixture(overrides = []) {
  const base = [
    { tMax: 32, tMin: 20, rain: 0 },
    { tMax: 35, tMin: 22, rain: 5 },
    { tMax: 38, tMin: 24, rain: 0 },
    { tMax: 30, tMin: 18, rain: 10 },
    { tMax: 29, tMin: 17, rain: 2 },
  ];
  overrides.forEach((o, i) => { if (o) Object.assign(base[i], o); });
  return {
    time: ['2025-06-15', '2025-06-16', '2025-06-17', '2025-06-18', '2025-06-19'],
    temperature_2m_max: base.map(d => d.tMax),
    temperature_2m_min: base.map(d => d.tMin),
    precipitation_sum: base.map(d => d.rain),
  };
}

function makeGeoResponse(name = 'Ludhiana', lat = 30.9, lon = 75.85) {
  return { results: [{ name, latitude: lat, longitude: lon }] };
}

function makeForecastResponse(daily) {
  return { daily };
}

// ---------- buildAlerts unit tests (pure, no I/O) ----------------------------

test('buildAlerts: no alerts for normal conditions', () => {
  const alerts = buildAlerts(makeDailyFixture());
  assert.equal(alerts.length, 0);
});

test('buildAlerts: heavy_rain alert when rain >= 50 mm', () => {
  const daily = makeDailyFixture([{ rain: 55 }]);
  const alerts = buildAlerts(daily);
  assert.equal(alerts.filter(a => a.type === 'heavy_rain').length, 1);
  assert.equal(alerts[0].day, '2025-06-15');
  assert.equal(alerts[0].value, 55);
});

test('buildAlerts: heavy_rain alert when rain >= 20 mm (moderate)', () => {
  const daily = makeDailyFixture([null, { rain: 25 }]);
  const alerts = buildAlerts(daily);
  assert.equal(alerts.filter(a => a.type === 'heavy_rain').length, 1);
  assert.equal(alerts[0].value, 25);
});

test('buildAlerts: no rain alert below 20 mm', () => {
  const daily = makeDailyFixture([{ rain: 19 }]);
  const alerts = buildAlerts(daily);
  assert.equal(alerts.filter(a => a.type === 'heavy_rain').length, 0);
});

test('buildAlerts: heat alert when tMax >= 40', () => {
  const daily = makeDailyFixture([null, null, { tMax: 42 }]);
  const alerts = buildAlerts(daily);
  assert.equal(alerts.filter(a => a.type === 'heat').length, 1);
  assert.equal(alerts[0].value, 42);
  assert.ok(alerts[0].message.includes('42°C'));
});

test('buildAlerts: no heat alert at 39°C', () => {
  const daily = makeDailyFixture([{ tMax: 39 }]);
  assert.equal(buildAlerts(daily).filter(a => a.type === 'heat').length, 0);
});

test('buildAlerts: frost alert when tMin <= 2', () => {
  const daily = makeDailyFixture([null, null, null, { tMin: 1 }]);
  const alerts = buildAlerts(daily);
  assert.equal(alerts.filter(a => a.type === 'frost').length, 1);
  assert.equal(alerts[0].value, 1);
  assert.ok(alerts[0].message.toLowerCase().includes('pala'));
});

test('buildAlerts: no frost alert at 3°C', () => {
  const daily = makeDailyFixture([{ tMin: 3 }]);
  assert.equal(buildAlerts(daily).filter(a => a.type === 'frost').length, 0);
});

test('buildAlerts: multiple alerts on same day', () => {
  // heavy rain + heat on day 0
  const daily = makeDailyFixture([{ tMax: 41, rain: 60 }]);
  const alerts = buildAlerts(daily);
  assert.equal(alerts.length, 2);
  assert.ok(alerts.some(a => a.type === 'heavy_rain'));
  assert.ok(alerts.some(a => a.type === 'heat'));
});

test('buildAlerts: alerts across multiple days', () => {
  const daily = makeDailyFixture([
    { rain: 55 },          // day 0 heavy rain
    { tMax: 41 },          // day 1 heat
    null,
    { tMin: 0 },           // day 3 frost
  ]);
  const alerts = buildAlerts(daily);
  assert.equal(alerts.length, 3);
});

// ---------- formatWeatherSummary unit tests ----------------------------------

test('formatWeatherSummary includes place name and all 5 days', () => {
  const summary = formatWeatherSummary('Ludhiana', makeDailyFixture());
  assert.ok(summary.startsWith('Ludhiana'));
  assert.ok(summary.includes('5-day'));
  // 5 day entries separated by semicolons
  assert.equal(summary.split(';').length, 5);
});

test('formatWeatherSummary formats temperature and rain correctly', () => {
  const daily = makeDailyFixture([{ tMax: 38, tMin: 24, rain: 12 }]);
  const summary = formatWeatherSummary('Amritsar', daily);
  assert.ok(summary.includes('38°C/24°C'));
  assert.ok(summary.includes('12mm'));
});

// ---------- getWeather unit tests (fetcher mocked) ---------------------------

test('getWeather resolves city name via geocoding', async () => {
  const daily = makeDailyFixture();
  let callCount = 0;
  const restore = stubFetcher(async (url) => {
    callCount++;
    if (url.includes('geocoding')) return makeGeoResponse();
    return makeForecastResponse(daily);
  });

  try {
    const result = await getWeather({ city: 'Ludhiana' });
    assert.equal(callCount, 2, 'should call geocoding then forecast');
    assert.equal(result.place, 'Ludhiana');
    assert.equal(result.lat, 30.9);
    assert.equal(result.lon, 75.85);
    assert.ok(result.summary.includes('Ludhiana'));
    assert.ok(Array.isArray(result.alerts));
  } finally {
    restore();
  }
});

test('getWeather uses lat/lon directly (skips geocoding)', async () => {
  const daily = makeDailyFixture();
  let callCount = 0;
  const restore = stubFetcher(async (url) => {
    callCount++;
    return makeForecastResponse(daily);
  });

  try {
    const result = await getWeather({ lat: 28.6, lon: 77.2 });
    assert.equal(callCount, 1, 'should only call forecast, not geocoding');
    assert.equal(result.lat, 28.6);
    assert.equal(result.lon, 77.2);
  } finally {
    restore();
  }
});

test('getWeather throws 400 when city not found', async () => {
  const restore = stubFetcher(async () => ({ results: [] }));
  try {
    await assert.rejects(
      () => getWeather({ city: 'NonexistentXYZ' }),
      (err) => {
        assert.equal(err.status, 400);
        assert.ok(err.message.includes('NonexistentXYZ'));
        return true;
      }
    );
  } finally {
    restore();
  }
});

test('getWeather throws 400 when no location provided', async () => {
  await assert.rejects(
    () => getWeather({}),
    (err) => { assert.equal(err.status, 400); return true; }
  );
});

test('getWeather returns alerts for extreme forecast', async () => {
  const daily = makeDailyFixture([{ tMax: 43, rain: 60 }, null, null, { tMin: 1 }]);
  const restore = stubFetcher(async (url) => {
    if (url.includes('geocoding')) return makeGeoResponse('Delhi', 28.6, 77.2);
    return makeForecastResponse(daily);
  });

  try {
    const result = await getWeather({ city: 'Delhi' });
    assert.ok(result.alerts.some(a => a.type === 'heat'));
    assert.ok(result.alerts.some(a => a.type === 'heavy_rain'));
    assert.ok(result.alerts.some(a => a.type === 'frost'));
  } finally {
    restore();
  }
});

// ---------- POST /advise integration: location + weather ---------------------

test('POST /advise with city returns weather block', async () => {
  const daily = makeDailyFixture();
  const restoreFetcher = stubFetcher(async (url) => {
    if (url.includes('geocoding')) return makeGeoResponse('Ludhiana', 30.9, 75.85);
    return makeForecastResponse(daily);
  });
  const restoreAdvice = stubAdvice(async () => ({
    advice: 'Fasal theek hai.',
    safetyNote: '⚠️ KVK se salah lo.',
  }));

  const server = await listen(createApp());
  try {
    const { status, body } = await post(server, '/advise', {
      question: 'gehun ko kitna paani doon?',
      language: 'hindi',
      location: { city: 'Ludhiana' },
    });
    assert.equal(status, 200);
    assert.ok(body.weather, 'response should include weather block');
    assert.equal(body.weather.place, 'Ludhiana');
    assert.ok(Array.isArray(body.weather.alerts));
    assert.ok(body.weather.summary.includes('Ludhiana'));
  } finally {
    server.close();
    restoreFetcher();
    restoreAdvice();
  }
});

test('POST /advise with lat/lon returns weather block', async () => {
  const daily = makeDailyFixture();
  const restoreFetcher = stubFetcher(async () => makeForecastResponse(daily));
  const restoreAdvice = stubAdvice(async () => ({
    advice: 'Crop is healthy.',
    safetyNote: '⚠️ Consult KVK.',
  }));

  const server = await listen(createApp());
  try {
    const { status, body } = await post(server, '/advise', {
      question: 'how much water for wheat?',
      language: 'english',
      location: { lat: 30.9, lon: 75.85 },
    });
    assert.equal(status, 200);
    assert.ok(body.weather);
    assert.ok(Array.isArray(body.weather.alerts));
  } finally {
    server.close();
    restoreFetcher();
    restoreAdvice();
  }
});

test('POST /advise without location returns no weather block', async () => {
  const restoreAdvice = stubAdvice(async () => ({
    advice: 'Generic advice.',
    safetyNote: '⚠️ KVK.',
  }));

  const server = await listen(createApp());
  try {
    const { status, body } = await post(server, '/advise', {
      question: 'gehun ki fasal peeli ho rahi hai',
      language: 'hindi',
    });
    assert.equal(status, 200);
    assert.equal(body.weather, undefined, 'no weather block when location not provided');
  } finally {
    server.close();
    restoreAdvice();
  }
});

test('POST /advise 400 when city not found', async () => {
  const restoreFetcher = stubFetcher(async (url) => {
    if (url.includes('geocoding')) return { results: [] };
    return makeForecastResponse(makeDailyFixture());
  });

  const server = await listen(createApp());
  try {
    const { status, body } = await post(server, '/advise', {
      question: 'valid question',
      language: 'hindi',
      location: { city: 'NonexistentXYZ' },
    });
    assert.equal(status, 400);
    assert.ok(body.error.includes('NonexistentXYZ'));
  } finally {
    server.close();
    restoreFetcher();
  }
});

test('POST /advise weather alerts appear in response for extreme forecast', async () => {
  const daily = makeDailyFixture([{ tMax: 42, rain: 55 }]);
  const restoreFetcher = stubFetcher(async (url) => {
    if (url.includes('geocoding')) return makeGeoResponse('Bikaner', 28.0, 73.3);
    return makeForecastResponse(daily);
  });
  const restoreAdvice = stubAdvice(async () => ({
    advice: 'Bahut garmi hai, dhyan rakho.',
    safetyNote: '⚠️ KVK se salah lo.',
  }));

  const server = await listen(createApp());
  try {
    const { status, body } = await post(server, '/advise', {
      question: 'aaj khaad daal sakta hoon?',
      language: 'hindi',
      location: { city: 'Bikaner' },
    });
    assert.equal(status, 200);
    assert.ok(body.weather.alerts.length >= 2, 'should have heat + heavy_rain alerts');
    assert.ok(body.weather.alerts.some(a => a.type === 'heat'));
    assert.ok(body.weather.alerts.some(a => a.type === 'heavy_rain'));
  } finally {
    server.close();
    restoreFetcher();
    restoreAdvice();
  }
});

test('POST /advise degrades gracefully when weather API fails', async () => {
  const restoreFetcher = stubFetcher(async () => {
    throw new Error('Network timeout');
  });
  const restoreAdvice = stubAdvice(async () => ({
    advice: 'General advice without weather.',
    safetyNote: '⚠️ KVK.',
  }));

  const server = await listen(createApp());
  try {
    const { status, body } = await post(server, '/advise', {
      question: 'valid question',
      language: 'english',
      location: { city: 'Somewhere' },
    });
    // Should still return 200 — weather failure is non-fatal
    assert.equal(status, 200);
    assert.ok(body.advice);
    assert.equal(body.weather, undefined, 'no weather block on API failure');
  } finally {
    server.close();
    restoreFetcher();
    restoreAdvice();
  }
});

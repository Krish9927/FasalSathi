/**
 * weather.js — Open-Meteo integration (free, no API key needed)
 *
 * Exports:
 *   getWeather(location)  → { summary, alerts, lat, lon, place }
 *   buildAlerts(daily)    → Alert[]   (pure function, easy to test)
 *   formatWeatherSummary  → string    (pure function, easy to test)
 *
 * location can be:
 *   { city: "Ludhiana" }
 *   { lat: 30.9, lon: 75.85 }
 */

// ---------- Alert rules (pure — no I/O) -------------------------------------

/**
 * @typedef {{ type: 'heavy_rain'|'heat'|'frost', day: string, value: number, message: string }} Alert
 */

/**
 * Scan a 5-day daily forecast and return rule-based alerts.
 * @param {object} daily  - Open-Meteo daily object
 * @param {string[]} daily.time
 * @param {number[]} daily.temperature_2m_max
 * @param {number[]} daily.temperature_2m_min
 * @param {number[]} daily.precipitation_sum
 * @returns {Alert[]}
 */
export function buildAlerts(daily) {
  const alerts = [];
  const { time, temperature_2m_max, temperature_2m_min, precipitation_sum } = daily;

  for (let i = 0; i < time.length; i++) {
    const day = time[i];
    const tMax = temperature_2m_max[i];
    const tMin = temperature_2m_min[i];
    const rain = precipitation_sum[i];

    if (rain >= 50) {
      alerts.push({
        type: 'heavy_rain',
        day,
        value: rain,
        message: `${day}: Bhaari baarish expected (${rain} mm). Khet mein khaad ya spray mat karo.`,
      });
    } else if (rain >= 20) {
      alerts.push({
        type: 'heavy_rain',
        day,
        value: rain,
        message: `${day}: Moderate baarish expected (${rain} mm). Irrigation rok lo.`,
      });
    }

    if (tMax >= 40) {
      alerts.push({
        type: 'heat',
        day,
        value: tMax,
        message: `${day}: Bahut zyada garmi (${tMax}°C). Subah ya shaam ko hi kaam karo, fasal ko extra paani do.`,
      });
    }

    if (tMin <= 2) {
      alerts.push({
        type: 'frost',
        day,
        value: tMin,
        message: `${day}: Pala girne ka darr (${tMin}°C). Fasal ko dhak lo ya smoke screens lagao.`,
      });
    }
  }

  return alerts;
}

/**
 * Turn a daily forecast into a compact text string for the Bedrock prompt.
 * Example: "Ludhiana (5-day): 15 Jun 38°C/24°C 0mm; 16 Jun 41°C/26°C 0mm; ..."
 */
export function formatWeatherSummary(place, daily) {
  const days = daily.time.map((d, i) => {
    const tMax = daily.temperature_2m_max[i];
    const tMin = daily.temperature_2m_min[i];
    const rain = daily.precipitation_sum[i];
    // "15 Jun" from "2025-06-15"
    const [, mm, dd] = d.split('-');
    const monthNames = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    const label = `${parseInt(dd, 10)} ${monthNames[parseInt(mm, 10) - 1]}`;
    return `${label} ${tMax}°C/${tMin}°C ${rain}mm`;
  });
  return `${place} (5-day forecast): ${days.join('; ')}`;
}

// ---------- HTTP helpers (can be replaced in tests via weather.fetcher) ------

/**
 * Exported as a plain object so tests can monkey-patch weather.fetcher.fetch
 * the same way tests patch bedrock.getAdvice.
 */
export const weatherFetcher = {
  async fetch(url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Weather API error: ${res.status}`);
    return res.json();
  },
};

// ---------- Main exported function -------------------------------------------

/**
 * Resolve location → coordinates → 5-day forecast → summary + alerts.
 *
 * @param {{ city?: string, lat?: number, lon?: number }} location
 * @returns {Promise<{ summary: string, alerts: Alert[], lat: number, lon: number, place: string }>}
 */
export async function getWeather(location) {
  let lat, lon, place;

  if (location.lat != null && location.lon != null) {
    lat = location.lat;
    lon = location.lon;
    place = location.city || `${lat},${lon}`;
  } else if (location.city) {
    // Geocoding via Open-Meteo's free geocoding API
    const geoUrl =
      `https://geocoding-api.open-meteo.com/v1/search` +
      `?name=${encodeURIComponent(location.city)}&count=1&language=en&format=json`;
    const geoData = await weatherFetcher.fetch(geoUrl);
    if (!geoData.results?.length) {
      throw Object.assign(new Error(`Location not found: "${location.city}"`), { status: 400 });
    }
    ({ latitude: lat, longitude: lon, name: place } = geoData.results[0]);
  } else {
    throw Object.assign(new Error('Provide city name or lat/lon.'), { status: 400 });
  }

  // Forecast API
  const forecastUrl =
    `https://api.open-meteo.com/v1/forecast` +
    `?latitude=${lat}&longitude=${lon}` +
    `&daily=temperature_2m_max,temperature_2m_min,precipitation_sum` +
    `&forecast_days=5&timezone=auto`;

  const forecastData = await weatherFetcher.fetch(forecastUrl);
  const daily = forecastData.daily;

  const summary = formatWeatherSummary(place, daily);
  const alerts = buildAlerts(daily);

  return { summary, alerts, lat, lon, place };
}

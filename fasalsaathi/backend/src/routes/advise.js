import { Router } from 'express';
import { bedrock } from '../bedrock.js';
import { getWeather } from '../weather.js';

const router = Router();

const VALID_LANGUAGES = new Set(['hindi', 'punjabi', 'english']);

/**
 * POST /advise
 *
 * Body (JSON):
 *   question    {string}           required — farmer's question (1–1000 chars)
 *   language    {string}           required — 'hindi' | 'punjabi' | 'english'
 *   crop        {string}           optional — crop name, e.g. "gehun"
 *   soil        {string}           optional — soil/fertiliser context (Step 7)
 *   location    {object}           optional — one of:
 *     { city: "Ludhiana" }
 *     { lat: 30.9, lon: 75.85 }
 *     { lat: 30.9, lon: 75.85, city: "Ludhiana" }  ← browser Geolocation + name
 *
 * Response 200:
 *   { advice, safetyNote, language, weather: { summary, alerts, place } }
 *
 * Response 400: validation error
 * Response 502: Bedrock unavailable
 */
router.post('/', async (req, res, next) => {
  const { question, language, crop, soil, location } = req.body ?? {};

  // --- Validation ---
  if (!question || typeof question !== 'string' || question.trim().length === 0) {
    return res.status(400).json({ error: 'question is required and must be a non-empty string.' });
  }
  if (question.trim().length > 1000) {
    return res.status(400).json({ error: 'question must be 1000 characters or fewer.' });
  }
  if (!language || !VALID_LANGUAGES.has(language)) {
    return res.status(400).json({ error: "language must be 'hindi', 'punjabi', or 'english'." });
  }

  // --- Weather (optional) ---
  let weatherSummary = '';
  let weatherResult = null;

  if (location) {
    try {
      weatherResult = await getWeather(location);
      weatherSummary = weatherResult.summary;
    } catch (err) {
      // 400-class: bad location input — tell the client
      if (err.status === 400) {
        return res.status(400).json({ error: err.message });
      }
      // Network / API errors: log and continue without weather (graceful degradation)
      console.warn('Weather fetch failed, continuing without it:', err.message);
    }
  }

  // --- Bedrock ---
  try {
    const { advice, safetyNote } = await bedrock.getAdvice({
      question: question.trim(),
      language,
      crop: crop?.trim() || '',
      weather: weatherSummary,
      soil: soil?.trim() || '',
    });

    const responseBody = { advice, safetyNote, language };
    if (weatherResult) {
      responseBody.weather = {
        summary: weatherResult.summary,
        alerts: weatherResult.alerts,
        place: weatherResult.place,
      };
    }

    return res.json(responseBody);
  } catch (err) {
    if (err.name?.includes('Bedrock') || err.$metadata) {
      console.error('Bedrock error:', err);
      return res.status(502).json({ error: 'AI service unavailable. Please try again shortly.' });
    }
    next(err);
  }
});

export default router;

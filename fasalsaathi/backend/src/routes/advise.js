import { Router } from 'express';
import { bedrock } from '../bedrock.js';

const router = Router();

const VALID_LANGUAGES = new Set(['hindi', 'punjabi', 'english']);

/**
 * POST /advise
 *
 * Body (JSON):
 *   question  {string}  required  — farmer's question (1–1000 chars)
 *   language  {string}  required  — 'hindi' | 'punjabi' | 'english'
 *   crop      {string}  optional  — crop name, e.g. "gehun"
 *   weather   {string}  optional  — weather summary (injected by frontend after Step 5)
 *   soil      {string}  optional  — soil/fertiliser context (injected after Step 7)
 *
 * Response 200:
 *   { advice: string, safetyNote: string, language: string }
 *
 * Response 400: validation error
 * Response 502: Bedrock unreachable or bad response
 */
router.post('/', async (req, res, next) => {
  const { question, language, crop, weather, soil } = req.body ?? {};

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

  try {
    const { advice, safetyNote } = await bedrock.getAdvice({
      question: question.trim(),
      language,
      crop: crop?.trim() || '',
      weather: weather?.trim() || '',
      soil: soil?.trim() || '',
    });

    return res.json({ advice, safetyNote, language });
  } catch (err) {
    // Surface Bedrock errors as 502 so the frontend shows a clear message
    if (err.name?.includes('Bedrock') || err.$metadata) {
      console.error('Bedrock error:', err);
      return res.status(502).json({ error: 'AI service unavailable. Please try again shortly.' });
    }
    next(err); // unknown errors go to the global handler
  }
});

export default router;

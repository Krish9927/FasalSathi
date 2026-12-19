import { BedrockRuntimeClient, InvokeModelCommand } from '@aws-sdk/client-bedrock-runtime';

// Model ID — Nova Lite is fast and cost-effective for text tasks
const MODEL_ID = process.env.BEDROCK_MODEL_ID || 'amazon.nova-lite-v1:0';

// Singleton client, reused across Lambda warm invocations
let _client;
export function getBedrockClient() {
  if (!_client) {
    _client = new BedrockRuntimeClient({ region: process.env.AWS_REGION || 'us-east-1' });
  }
  return _client;
}

// Language config: system instruction + safety note per language
const LANG = {
  hindi: {
    instruction: 'Tum ek anubhavi krishi salahkar ho. Sirf Hindi mein jawab do. Saral bhasha use karo jo ek aam kisan samajh sake.',
    safetyNote: '⚠️ Koi bhi dawai ya rasaayan istemal karne se pehle apne nazdiki Krishi Vigyan Kendra ya kisan salahkar se zaroor salah lo.',
  },
  punjabi: {
    instruction: 'Tusi ik tajurbekar kheti salaahkar ho. Sirf Punjabi vich jawab devo. Aasaan boli varton jo ik aam kisan samajh sake.',
    safetyNote: '⚠️ Koi vi dawai ya rasayan vartan ton pehlan apne nazdiki Krishi Vigyan Kendra ya kisan salaahkar naal zaroor salah karo.',
  },
  english: {
    instruction: 'You are an experienced agricultural advisor. Reply only in English. Use simple, practical language that a small farmer can understand.',
    safetyNote: '⚠️ Before applying any pesticide or chemical, consult your nearest Krishi Vigyan Kendra or agricultural extension officer.',
  },
};

/**
 * Build the prompt sent to Bedrock.
 * @param {object} p
 * @param {string} p.question  - Farmer's question
 * @param {string} p.crop      - Crop name (optional)
 * @param {string} p.language  - 'hindi' | 'punjabi' | 'english'
 * @param {string} [p.weather] - Weather context (optional, added in Step 5)
 * @param {string} [p.soil]    - Soil context (optional, added in Step 7)
 */
export function buildPrompt({ question, crop, language, weather, soil }) {
  const lang = LANG[language] || LANG.hindi;
  const cropLine = crop ? `Fasal / Crop: ${crop}` : '';
  const weatherLine = weather ? `Mausam / Weather: ${weather}` : '';
  const soilLine = soil ? `Mitti / Soil: ${soil}` : '';

  const context = [cropLine, weatherLine, soilLine].filter(Boolean).join('\n');

  return {
    system: lang.instruction,
    userMessage: `${context ? context + '\n\n' : ''}Sawaal / Question: ${question}`,
    safetyNote: lang.safetyNote,
  };
}

/**
 * Call Bedrock and return the advice text.
 * Throws on network or model errors — caller handles HTTP response.
 *
 * The route calls bedrock.getAdvice (not this function directly) so that
 * tests can reassign bedrock.getAdvice on the exported object without
 * fighting ESM's non-configurable named exports.
 */
async function getAdvice({ question, crop, language, weather, soil }, client) {
  const bedrockClient = client || getBedrockClient();
  const { system, userMessage, safetyNote } = buildPrompt({ question, crop, language, weather, soil });

  const payload = {
    modelId: MODEL_ID,
    contentType: 'application/json',
    accept: 'application/json',
    body: JSON.stringify({
      system: [{ text: system }],
      messages: [{ role: 'user', content: [{ text: userMessage }] }],
      inferenceConfig: {
        maxTokens: 512,
        temperature: 0.4,
        topP: 0.9,
      },
    }),
  };

  const command = new InvokeModelCommand(payload);
  const response = await bedrockClient.send(command);
  const result = JSON.parse(Buffer.from(response.body).toString('utf-8'));

  // Nova Lite response shape: output.message.content[0].text
  const text = result?.output?.message?.content?.[0]?.text;
  if (!text) throw new Error('Unexpected Bedrock response shape');

  return { advice: text, safetyNote };
}

/**
 * Exported as a plain object so tests can monkey-patch bedrock.getAdvice
 * without fighting ESM module namespace restrictions.
 */
export const bedrock = { getAdvice };

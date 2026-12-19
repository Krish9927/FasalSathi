import { useState, useCallback } from 'react';
import { API_URL } from './config.js';

// ─── Static content per language ────────────────────────────────────────────

const LANG_META = {
  hindi: {
    label: 'हिंदी',
    placeholder: 'जैसे: मेरी गेहूँ की फसल पीली हो रही है…',
    cropPlaceholder: 'जैसे: गेहूँ, धान, सरसों',
    cityPlaceholder: 'जैसे: लुधियाना, जयपुर…',
    submitBtn: '🌿 सलाह लो',
    loadingBtn: 'सोच रहे हैं…',
    locationBtn: 'मेरी लोकेशन',
    locating: 'लोकेशन मिल रही है…',
    cityLabel: 'शहर / गाँव का नाम',
    cropLabel: 'फसल का नाम',
    questionLabel: 'आपका सवाल',
    langLabel: 'भाषा चुनें',
    alertTitle: 'मौसम चेतावनी',
    weatherTitle: '5 दिन का मौसम',
    errorPrefix: 'कुछ गड़बड़ हुई:',
  },
  punjabi: {
    label: 'ਪੰਜਾਬੀ',
    placeholder: 'ਜਿਵੇਂ: ਮੇਰੀ ਕਣਕ ਪੀਲੀ ਹੋ ਰਹੀ ਹੈ…',
    cropPlaceholder: 'ਜਿਵੇਂ: ਕਣਕ, ਝੋਨਾ, ਸਰ੍ਹੋਂ',
    cityPlaceholder: 'ਜਿਵੇਂ: ਲੁਧਿਆਣਾ, ਅੰਮ੍ਰਿਤਸਰ…',
    submitBtn: '🌿 ਸਲਾਹ ਲਓ',
    loadingBtn: 'ਸੋਚ ਰਹੇ ਹਾਂ…',
    locationBtn: 'ਮੇਰੀ ਲੋਕੇਸ਼ਨ',
    locating: 'ਲੋਕੇਸ਼ਨ ਮਿਲ ਰਹੀ ਹੈ…',
    cityLabel: 'ਸ਼ਹਿਰ / ਪਿੰਡ ਦਾ ਨਾਮ',
    cropLabel: 'ਫ਼ਸਲ ਦਾ ਨਾਮ',
    questionLabel: 'ਤੁਹਾਡਾ ਸਵਾਲ',
    langLabel: 'ਭਾਸ਼ਾ ਚੁਣੋ',
    alertTitle: 'ਮੌਸਮ ਚੇਤਾਵਨੀ',
    weatherTitle: '5 ਦਿਨ ਦਾ ਮੌਸਮ',
    errorPrefix: 'ਕੁਝ ਗੜਬੜ ਹੋਈ:',
  },
  english: {
    label: 'English',
    placeholder: 'e.g. My wheat crop is turning yellow…',
    cropPlaceholder: 'e.g. Wheat, Rice, Mustard',
    cityPlaceholder: 'e.g. Ludhiana, Jaipur…',
    submitBtn: '🌿 Get Advice',
    loadingBtn: 'Thinking…',
    locationBtn: 'Use my location',
    locating: 'Getting location…',
    cityLabel: 'City / Village name',
    cropLabel: 'Crop name',
    questionLabel: 'Your question',
    langLabel: 'Choose language',
    alertTitle: 'Weather Alert',
    weatherTitle: '5-day Forecast',
    errorPrefix: 'Something went wrong:',
  },
};

const ALERT_ICONS = { heavy_rain: '🌧️', heat: '🌡️', frost: '❄️' };
const ALERT_COLORS = { heavy_rain: 'alert-rain', heat: 'alert-heat', frost: 'alert-frost' };

// ─── Sub-components ─────────────────────────────────────────────────────────

function LangSelector({ value, onChange }) {
  return (
    <div className="lang-selector" role="group" aria-label="Language selector">
      {Object.entries(LANG_META).map(([key, meta]) => (
        <button
          key={key}
          type="button"
          className={`lang-btn${value === key ? ' lang-btn--active' : ''}`}
          onClick={() => onChange(key)}
          aria-pressed={value === key}
        >
          {meta.label}
        </button>
      ))}
    </div>
  );
}

function WeatherStrip({ weather, t }) {
  if (!weather) return null;
  return (
    <div className="weather-strip">
      <p className="weather-title">📍 {weather.place} — {t.weatherTitle}</p>
      <p className="weather-summary">{weather.summary}</p>
      {weather.alerts.length > 0 && (
        <div className="alert-badges">
          <span className="alert-label">{t.alertTitle}:</span>
          {weather.alerts.map((a, i) => (
            <span key={i} className={`alert-badge ${ALERT_COLORS[a.type] || ''}`}>
              {ALERT_ICONS[a.type] || '⚠️'} {a.message}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

function AdviceCard({ advice, safetyNote, weather, t }) {
  return (
    <div className="advice-card">
      <WeatherStrip weather={weather} t={t} />
      <div className="advice-text">{advice}</div>
      {safetyNote && (
        <div className="safety-note">{safetyNote}</div>
      )}
    </div>
  );
}

// ─── Main App ────────────────────────────────────────────────────────────────

export default function App() {
  const [language, setLanguage] = useState('hindi');
  const [city, setCity] = useState('');
  const [crop, setCrop] = useState('');
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [locating, setLocating] = useState(false);
  const [result, setResult] = useState(null);   // { advice, safetyNote, weather }
  const [error, setError] = useState('');
  const [geoCoords, setGeoCoords] = useState(null); // { lat, lon } from browser

  const t = LANG_META[language];

  // Browser Geolocation
  const handleUseLocation = useCallback(() => {
    if (!navigator.geolocation) return;
    setLocating(true);
    setGeoCoords(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGeoCoords({ lat: pos.coords.latitude, lon: pos.coords.longitude });
        setCity(''); // clear city text when using GPS
        setLocating(false);
      },
      () => setLocating(false)
    );
  }, []);

  // Build location payload
  function buildLocation() {
    if (geoCoords) return { lat: geoCoords.lat, lon: geoCoords.lon };
    if (city.trim()) return { city: city.trim() };
    return null;
  }

  // Submit
  async function handleSubmit(e) {
    e.preventDefault();
    if (!question.trim()) return;

    setLoading(true);
    setError('');
    setResult(null);

    const body = {
      question: question.trim(),
      language,
      crop: crop.trim() || undefined,
      location: buildLocation() || undefined,
    };

    try {
      const res = await fetch(`${API_URL}/advise`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `Error ${res.status}`);
      setResult(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="app">
      {/* ── Header ── */}
      <header className="header">
        <div className="header-inner">
          <span className="logo">🌾</span>
          <div>
            <h1 className="app-title">FasalSaathi</h1>
            <p className="app-subtitle">AI Kisan Salahkar</p>
          </div>
        </div>
      </header>

      <main className="main">
        <form className="form" onSubmit={handleSubmit} noValidate>

          {/* ── Language ── */}
          <div className="field">
            <label className="field-label">{t.langLabel}</label>
            <LangSelector value={language} onChange={(l) => { setLanguage(l); setResult(null); }} />
          </div>

          {/* ── Location ── */}
          <div className="field">
            <label className="field-label" htmlFor="city">{t.cityLabel}</label>
            <div className="location-row">
              <input
                id="city"
                className="input"
                type="text"
                value={geoCoords ? `📍 ${geoCoords.lat.toFixed(3)}, ${geoCoords.lon.toFixed(3)}` : city}
                onChange={(e) => { setCity(e.target.value); setGeoCoords(null); }}
                placeholder={t.cityPlaceholder}
                disabled={locating}
              />
              <button
                type="button"
                className="loc-btn"
                onClick={handleUseLocation}
                disabled={locating}
                title={t.locationBtn}
              >
                {locating ? '⏳' : '📍'}
              </button>
            </div>
            {locating && <p className="hint">{t.locating}</p>}
          </div>

          {/* ── Crop ── */}
          <div className="field">
            <label className="field-label" htmlFor="crop">{t.cropLabel}</label>
            <input
              id="crop"
              className="input"
              type="text"
              value={crop}
              onChange={(e) => setCrop(e.target.value)}
              placeholder={t.cropPlaceholder}
            />
          </div>

          {/* ── Question ── */}
          <div className="field">
            <label className="field-label" htmlFor="question">{t.questionLabel}</label>
            <textarea
              id="question"
              className="textarea"
              rows={4}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder={t.placeholder}
              maxLength={1000}
              required
            />
            <p className="char-count">{question.length} / 1000</p>
          </div>

          {/* ── Submit ── */}
          <button
            type="submit"
            className="submit-btn"
            disabled={loading || !question.trim()}
          >
            {loading ? t.loadingBtn : t.submitBtn}
          </button>
        </form>

        {/* ── Error ── */}
        {error && (
          <div className="error-box" role="alert">
            {t.errorPrefix} {error}
          </div>
        )}

        {/* ── Result ── */}
        {result && (
          <AdviceCard
            advice={result.advice}
            safetyNote={result.safetyNote}
            weather={result.weather}
            t={t}
          />
        )}
      </main>
    </div>
  );
}

import { useEffect, useState } from 'react';
import { API_URL } from './config.js';

// Step 1 placeholder: proves frontend -> CloudFront -> API Gateway -> Lambda works end to end.
export default function App() {
  const [status, setStatus] = useState('checking');

  useEffect(() => {
    fetch(`${API_URL}/health`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d) => setStatus(d.ok ? 'online' : 'offline'))
      .catch(() => setStatus('offline'));
  }, []);

  return (
    <main style={{ fontFamily: 'system-ui, sans-serif', maxWidth: 480, margin: '3rem auto', padding: '0 1rem' }}>
      <h1>FasalSaathi</h1>
      <p>AI crop advisor for small farmers.</p>
      <p>
        Backend: <strong>{status}</strong>
      </p>
    </main>
  );
}

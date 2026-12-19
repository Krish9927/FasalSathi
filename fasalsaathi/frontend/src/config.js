// API base URL is injected at build time (deploy.sh sets VITE_API_URL).
// Local dev falls back to the Express dev server.
export const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:3001').replace(/\/$/, '');

// Local dev server: `npm start` then open http://localhost:3001/health
import { createApp } from './app.js';

const port = process.env.PORT || 3001;
createApp().listen(port, () => console.log(`FasalSaathi API on http://localhost:${port}`));

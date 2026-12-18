import { createApp } from '../server/app.js';

// Vercel serverless function. vercel.json rewrites every /api/* request here, and
// Express routes on the original path. The CDN serves the frontend from dist/.
export default await createApp();

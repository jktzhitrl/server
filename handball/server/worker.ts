// Cloudflare-Workers-Einstiegspunkt. Statische Dateien liefert die Assets-Bindung (kostenlos und
// unbegrenzt); nur /api/* wird vom Worker verarbeitet.
import { app } from './app.ts';
export default app;

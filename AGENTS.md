# Folio development

Use the existing checkout in isolated cloud tasks. Run `npm ci` from the repository root, then `npm run dev`. Browser tests expect demo mode on port 3000 by default. Before shipping, run `npm run check`, `npm run lint`, `npm run build`, and the browser suite.

Keep the demo/cloud storage boundary explicit. Enforce production authorization in Supabase SQL and Storage policies. Never use service credentials in the client. Preserve backup compatibility and original timestamps. When SQL or client authorization changes, verify signed-out and cross-owner access on a disposable Supabase project before release.

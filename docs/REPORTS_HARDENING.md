# Reports and frontend hardening

## Current scope

The Reports page currently presents fictional demo data for attendance, academic progress, student support and fees. CSV export includes only the rows visible after filtering. Demo data is explicitly labeled and should not be used for operational decisions. This UI is not connected to the Reports API yet.

## Frontend safeguards

- CSV cells are quoted and embedded quotes escaped; cells beginning with spreadsheet formula markers (`=`, `+`, `-`, or `@`, including leading control/space characters) are prefixed to prevent formula execution in spreadsheet software.
- Student-level report examples remain behind the existing authenticated, role-gated application routes. When connecting live data, preserve the API's school and teacher-class scope; never fetch reports directly from Supabase in the browser.
- Student information should only be shared with authorized staff. Do not put access tokens, service-role credentials, or personal student details in logs or client-side environment variables.
- Tables have captions and semantic column headers, controls have visible labels, and the empty search state explains how to recover.

## Before deployment

1. Replace demo fixtures with the authenticated FastAPI `/api/v1/reports/{type}` endpoint and handle loading, empty, and error responses.
2. Verify teacher reports are scoped to assigned classes and administrators to their school; enforce this on the server and database, not only in the UI.
3. Run frontend lint, unit tests and production build; run backend, ML and database tests before release.
4. Configure production Supabase URL, public anon key and API URL through the hosting provider. Never expose the Supabase service-role key to Vite or the browser.
5. Test keyboard navigation, small screens, CSV output in target spreadsheet software, and access controls using both administrator and teacher accounts.
6. Use HTTPS for deployed frontend and API; restrict CORS to the deployed origin and review authentication redirect URLs.

## Verification commands

```sh
cd frontend
npm ci
npm run lint
npm run test:run
npm run build
```

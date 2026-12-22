# observability

Browser errors caught by the app's error boundaries are sent to
`POST /api/v1/client-errors`, which passes them through the same scrubbing and
reporter as server errors (`src/lib/observability/report-error.ts`). The browser
never talks to the error tracker directly (CSP `connect-src 'self'`, and the
tracker's address stays a server secret).

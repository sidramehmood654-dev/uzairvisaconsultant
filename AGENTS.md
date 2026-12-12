# Project technical decisions

- Generate sitemap-route HTML with self-referencing canonicals and route those paths through explicit Vercel rewrites before the SPA fallback, so crawlers receive the correct canonical before JavaScript while other routes, assets, and APIs retain existing behavior.
- Inspect applicant files locally for document content and faces, then route every write through the authenticated `upload-document` Edge Function, which independently enforces category, size, MIME, and file signatures; block direct client upload and metadata insertion so validation cannot be bypassed.
- Enforce application and document decision-field permissions in database triggers because owner-row access alone cannot distinguish clients from staff.
- Require an existing administrator for role assignment because first-user self-claim can expose all client records.
- Derive transactional recipients from server records and route test messages to the signed-in sender because caller-selected recipients create an open relay.
- Use authenticated storage reads for staff previews because signed URLs remain usable after role removal until they expire.
- Build form rate-limit keys from trusted edge-provided client IP metadata because caller-supplied forwarding headers can target other visitors.

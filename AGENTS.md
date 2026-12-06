# Project technical decisions

- Vercel routes extensionless non-API paths to the SPA entry point so React Router pages support direct visits and refreshes without capturing assets or API endpoints.
- Inspect applicant files locally for document content and faces, then route every write through the authenticated `upload-document` Edge Function, which independently enforces category, size, MIME, and file signatures; block direct client upload and metadata insertion so validation cannot be bypassed.
- Enforce application and document decision-field permissions in database triggers because owner-row access alone cannot distinguish clients from staff.
- Require an existing administrator for role assignment because first-user self-claim can expose all client records.
- Derive transactional recipients from server records and route test messages to the signed-in sender because caller-selected recipients create an open relay.
- Use authenticated storage reads for staff previews because signed URLs remain usable after role removal until they expire.
- Build form rate-limit keys from trusted edge-provided client IP metadata because caller-supplied forwarding headers can target other visitors.

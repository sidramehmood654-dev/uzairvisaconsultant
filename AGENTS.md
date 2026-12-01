# Project technical decisions

- Vercel routes extensionless non-API paths to the SPA entry point so React Router pages support direct visits and refreshes without capturing assets or API endpoints.
- Inspect applicant files locally for document content and faces, then route every write through the authenticated `upload-document` Edge Function, which independently enforces category, size, MIME, and file signatures; block direct client upload and metadata insertion so validation cannot be bypassed.
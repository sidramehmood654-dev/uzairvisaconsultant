# Security fixes

- [x] Enforce staff-only application and document decisions; block role self-claim and cross-account role lookups.
- [x] Restrict email recipients to saved applicants or the signed-in sender; remove addresses from logs.
- [x] Use trusted edge IP metadata for form limits; avoid a shared limit when that metadata is absent.
- [x] Replace staff bearer-link previews with authenticated file reads.
- [x] Pass focused tests, update only the selected security findings, and verify the working tree.
- [ ] Publish the updated MCP bundle — the development deploy withheld it; database guards already block unauthorized status edits.

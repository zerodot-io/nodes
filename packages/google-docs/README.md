# @zerodot/google-docs

Create and edit Google Docs documents.

## Operations

- **Create** - create a new document with a title.
- **Get** - fetch a document by URL or ID, with optional tabs content and suggestions view mode.
- **Insert text** - insert text at a UTF-16 index or at the end of a segment/tab.
- **Replace all text** - replace all occurrences of text, with optional case matching.
- **Batch update** - run raw Google Docs `batchUpdate` requests for advanced edits.

## Authentication

Supports Google OAuth2 and a Google service account JSON key. The credential is tested with a harmless request to a nonexistent document; a 404 or 400 response means the credential and Docs API access are working.

## Notes

- Document IDs can be provided as a full Google Docs URL or the bare ID.
- Google Docs indexes are UTF-16 code units.
- `batchUpdate` requests are atomic: if one request is invalid, the whole batch fails.
- An empty `segmentId` targets the document body; an omitted `tabId` targets the first tab.

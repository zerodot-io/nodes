# @zerodot/sendgrid

SendGrid node package for zerodot.

## Credential

Create a **SendGrid API Key** credential.

- **API Key**: SendGrid API key with the permissions needed by the operations you use.
- **Base URL**: `https://api.sendgrid.com` (global) or `https://api.eu.sendgrid.com` (EU regional subusers).

The credential test calls `GET /v3/scopes`.

## Operations

- **Mail**: Send
- **Contact**: Upsert, Search (SGQL), Get by Emails, Delete
- **List**: Get Many, Create, Delete
- **Template**: Get Many, Get, Create
- **Stat**: Get Global

## Notes

- Mail Send uses `POST /v3/mail/send` and returns `{ "success": true, "statusCode": 202 }` on success.
- Contact upsert and some delete operations return a SendGrid `job_id` because they are processed asynchronously.
- Contact search returns the first 50 matching contacts.
- Template and list listing support `page_size` and `page_token` pagination.
- Global stats require `start_date` in `YYYY-MM-DD` format.
- The node retries on HTTP 429 responses with basic backoff/reset handling.


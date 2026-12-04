# @zerodot/airtable

Airtable node package for zerodot.

## Credential

Create an **Airtable Personal Access Token** credential with a personal access token from Airtable.

- Personal access tokens can be created in the [Airtable Builder Hub](https://airtable.com/create/tokens).
- The credential test calls `GET /v0/meta/whoami`.

## Operations

- **Record**: List, Get, Create, Update, Delete

## Notes

- Airtable API base URL: `https://api.airtable.com/v0`.
- List supports filters, view, field selection, sort JSON, and offset pagination. Enable **Return All** to fetch all pages up to the limit.
- Create and Update accept record `fields` as an object. Set **Typecast** to let Airtable convert string values.
- Delete removes a single record by record ID using repeated `records[]` query parameters.
- Rate limits are retried on HTTP 429, respecting `Retry-After` when present.


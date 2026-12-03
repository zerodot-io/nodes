# @zerodot/sentry

Sentry node package for zerodot.

## Credential

Create a **Sentry auth token** credential with an auth token from Sentry. Set the server to `https://sentry.io` for Sentry.io, or your self-hosted Sentry base URL.

## Operations

- **Organization**: List, Get
- **Project**: List, Get
- **Issue**: List, Get, Update, Delete

## Notes

- Uses the Sentry Web API (`/api/0`).
- Issue listing requires an organization slug and project slug.
- Issue updates can set status (for example `resolved`, `unresolved`, or `ignored`) and assignment.

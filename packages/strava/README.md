# @zerodot/strava

Strava node package for zerodot.

## Credential

Create a **Strava access token** credential with an OAuth 2.0 access token from the [Strava API](https://developers.strava.com/).

The token needs scopes for the operations you use (for example `activity:read`, `activity:read_all`, `activity:write`, or `profile:read_all`).

## Operations

- **Activity**: Get, Get All, Create
- **Athlete**: Get
- **Club**: Get, Get All

## Notes

- Strava API v3 base URL: `https://www.strava.com/api/v3`
- `Get All` operations use `page` and `per_page` pagination.
- Creating an activity requires an access token with `activity:write` scope.

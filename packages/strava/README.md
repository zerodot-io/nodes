# @zerodot/strava

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/strava/strava.svg" alt="Strava logo" width="48" height="48">

Get and create activities, get the athlete profile, and get and list clubs on Strava. The node calls the Strava API v3 with an OAuth 2.0 access token. It has no trigger.

## Install

In zerodot, go to **System > Nodes** and install **Strava**.

Manual: install `@zerodot/strava` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### Strava (`strava.api`)

The API base URL is `https://www.strava.com/api/v3`.

- **Activity**: Get, Get All, Create
- **Athlete**: Get
- **Club**: Get, Get All

**Get and Get All.** **Get** an activity needs **Activity ID**. **Get** a club needs **Club ID**. **Get** an athlete takes no fields. It returns the athlete that owns the access token.

**Get All** lists the activities of the athlete (`/athlete/activities`), or the clubs of the athlete (`/athlete/clubs`). Set **Page** (1 or more, default 1) and **Per Page** (1 to 200, default 30). The node fetches one page per run. To read more pages, change **Page**.

**Create.** Creating an activity needs these fields:

- **Name**
- **Sport Type**, for example `Run`, `Ride`, or `Swim`
- **Start Date (Local)**, in ISO 8601 format, for example `2026-12-03T10:15:30Z`
- **Elapsed Time**, in seconds (0 or more)

**Description** and **Distance** are optional. Distance is in meters. An empty description is not sent.

**Output.** The node returns the JSON answer of Strava in `data`. For **Get All**, the list is under `value`. When Strava sends no body, the output is `{ "success": true }`.

**Errors.** When Strava returns an error, the run fails. The message has the status code and the detail from Strava. For status 401, 403, 404, and 429, the message also has a short hint. The node does not retry a failed call.

**Limits.** Each call stops after **Timeout** (`timeoutMs`, default 30000 ms, maximum 300000 ms). The node does not handle the Strava rate limit beyond the 429 hint.

**Binary data.** The node does not read or write binary data.

**Destructive operations.** The node has no delete operation. **Create** adds a new activity each time it runs.

## Credentials

### Strava access token (`strava.accessToken`)

- **Access Token** (`accessToken`): the OAuth 2.0 access token. This field is secret.

The token needs the Strava scopes for the operations that you use, for example `activity:read`, `activity:read_all`, or `profile:read_all`. **Create** needs `activity:write`. A 403 error can mean the token lacks a scope that the operation needs. The node does not refresh the token. Paste a token that is still valid.

The credential test calls `GET /athlete`.

Setup:

1. Get an OAuth 2.0 access token for the Strava API. See the [Strava developer documentation](https://developers.strava.com/).
2. In zerodot, create a **Strava access token** credential.
3. Paste the token into **Access Token**.
4. Save the credential. zerodot runs the test.

## License

AGPL-3.0-only

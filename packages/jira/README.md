# @zerodot/jira

Jira Cloud node package for zerodot.

## Credentials

- **Jira API token**: email, API token, and site domain (for example `acme.atlassian.net` or `acme`). Uses Jira Cloud REST API v3 with Basic auth.
- **Jira OAuth2**: Atlassian 3LO OAuth2 with `clientId`, `clientSecret`, and `cloudId`. The API base is `https://api.atlassian.com/ex/jira/{cloudId}/rest/api/3/...`.

Both credentials are tested with `GET /rest/api/3/myself`.

## Resources and operations

- **Issue**: get, create, update, assign, get transitions, transition, search
- **Issue Comment**: add, get many
- **Project**: get, get many
- **User**: search, get current
- **Myself**: get

## Notes

- Issue search uses Jira enhanced JQL search (`/search/jql`) with token pagination.
- Project and comment listing use classic `startAt`/`maxResults` pagination.
- Description and comment body accept plain text and are converted to minimal Atlassian Document Format (ADF). Raw ADF document objects are also accepted when passed as JSON.


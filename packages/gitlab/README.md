# @zerodot/gitlab

GitLab node package for zerodot.

## Credential

Create a **GitLab access token** credential with a personal, project, or group access token. Set the server to `https://gitlab.com/api/v4` for GitLab.com, or your self-hosted GitLab API URL.

## Operations

- **Issue**: Create, Get, List, Update, Create Note
- **Merge Request**: Create, Get, List, Update, Create Note
- **Project**: Get, List
- **Branch**: Create, Get, List, Delete

## Notes

- `Project ID` accepts a numeric project ID or a URL-encoded project path (for example `group%2Fproject`).
- `IID` is the internal issue or merge request ID shown in GitLab.
- List operations can return all pages or a limited number of results.

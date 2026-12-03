# @zerodot/gitea

Gitea node package for zerodot.

## Credential

Create a **Gitea API** credential with:

- **Base URL**: Your Gitea API base URL, for example `https://gitea.example.com/api/v1`
- **Access Token**: A Gitea personal access token

## Operations

- **Issue**: Create, Get, List
- **Repository**: Create, Get, List

## Notes

- Repository List can return repositories for the authenticated user, a specific user, or an organization.
- Repository Create creates a repository in the authenticated user's account when Owner is empty, or in an organization when Owner is provided.
- Issue List returns issues only (pull requests are excluded).

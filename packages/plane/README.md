# @zerodot/plane

Plane node package for zerodot.

## Credential

Create a **Plane API key** credential with an API key from Plane and, for self-hosted instances, the base URL of your Plane instance.

- **API keys** can be created in Plane under **Profile Settings > Personal Access Tokens**.
- **Base URL** defaults to `https://api.plane.so` for Plane Cloud.

## Operations

- **Project**: List, Get
- **Issue**: Create, Get, List

## Notes

- Plane API v2 is used: `https://api.plane.so/api/v2`
- Most operations require a workspace slug.
- Issue operations require a project ID.

# @zerodot/linkedin

LinkedIn node package for zerodot.

## Credential

Create a **LinkedIn access token** credential with an OAuth 2.0 access token from the [LinkedIn Developer Portal](https://www.linkedin.com/developers/).

- Posting requires a token with scopes such as `w_member_social` and access to the member identity.
- Reading the authenticated profile uses the OpenID Connect `/v2/userinfo` endpoint and typically requires `openid` and `profile` scopes.

## Operations

- **Post**: Create, Delete
- **User**: Get Current User

## Notes

- LinkedIn API base URL: `https://api.linkedin.com`
- Create post uses `POST /v2/ugcPosts` with an author URN like `urn:li:person:...`.
- Delete post uses `DELETE /v2/ugcPosts/{postUrn}` where `postUrn` is the full post URN.
- Get current user uses `GET /v2/userinfo`.

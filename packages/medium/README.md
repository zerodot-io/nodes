# @zerodot/medium

Medium node package for zerodot.

## Credential

Create a **Medium integration token** credential with an integration token from Medium.

- Generate an integration token in Medium under **Settings > Security and apps > Integration tokens**.

## Operations

- **User**: Get Me
- **Publication**: List, Get Contributors
- **Post**: Create

## Notes

- Medium API base URL: `https://api.medium.com/v1`
- Listing publications requires a user ID. Use **User > Get Me** to get your user ID.
- Creating a post requires a title, content, and either a user ID or a publication ID. If a publication ID is provided, the post is created under that publication.
- Tags are comma-separated; Medium uses the first three tags.

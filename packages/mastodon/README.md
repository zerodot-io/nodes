# @zerodot/mastodon

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/mastodon/mastodon.svg" alt="Mastodon logo" width="48" height="48">

Post statuses, read timelines, search, and manage your Mastodon account. Use it to publish updates, interact with posts, and work with any Mastodon-compatible instance.

## Install

In zerodot, go to **System > Nodes** and install **Mastodon**.

Manual: install `@zerodot/mastodon` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### Mastodon (`mastodon.api`)

- **Status**: create, get, delete, favourite, boost, unboost
- **Timeline**: get home timeline, get public timeline
- **Account**: get current account, get an account, search accounts
- **Search**: search accounts, hashtags, and statuses

Status creation supports text, visibility (`public`, `unlisted`, `private`, `direct`), spoiler text, reply ID, language, and sensitive flag. Timeline and search operations support a limit (up to 40). Public timeline can filter to local posts or posts with media. Account and global search can resolve remote accounts.

When Mastodon returns an error, the node fails with the status and the message. The access token is never included in error messages.

## Credential

**Mastodon access token** (`mastodon.accessToken`): `instanceUrl` is the address of your Mastodon instance, such as `https://mastodon.social`. `accessToken` is an application access token from **Preferences > Development** on your instance. The **Test** button verifies the token with `GET /api/v1/accounts/verify_credentials`.

## License

AGPL-3.0-only

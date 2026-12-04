# @zerodot/substack

Substack node package for zerodot.

## Overview

This package provides a safe, read-only v1 integration with Substack publications through public RSS feed endpoints. Substack does not offer a generally supported official public API for publication management, so this node does **not** use unofficial session-cookie or internal APIs.

## Credential

No credential is required. The node reads public Substack RSS feeds.

## Operations

- **Publication**: Get publication metadata (title, description, link, author, image)
- **Post**: List recent posts (title, link, guid, publication date, author, description/content snippet)

## Notes

- Input is a Substack publication URL or custom domain (for example `https://example.substack.com`).
- The node fetches the public RSS feed at `/feed`.
- Only public, read-only data exposed by RSS is returned.

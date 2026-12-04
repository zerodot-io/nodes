# AGENTS.md

Rules for AI agents that work in this repository.

## Repository

- One package per node: `packages/<name>/`.
- Commands: `pnpm install`, `pnpm run lint`, `pnpm run check-types`, `pnpm test`, `pnpm run build`, `pnpm run check-labels`.
- Use `packages/gmail/` as the reference for structure, code style, tests and README.
- License header: `AGPL-3.0-only`.
- `zerodot.categories` in package.json must use only the category IDs listed in `scripts/build-catalog.mjs`. Add a new category there only when none fits.

## Process

- Use subagents, in batches of up to 5 nodes. Finish and verify a batch before starting the next.
- Give each subagent its own git worktree and branch, and pass it the Icon, README and Quality rules below in full.
- Skip nodes that already exist in packages/, and say which you skipped.
- Use only the service's official API docs for endpoints, auth, scopes, pagination and limits. Don't guess. If there is no official public API, stop that node and ask me.

## Icon rules (strict)

1. Look for the official logo as SVG, in this order:
   a. https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons/svg/<slug>.svg (browse https://dashboardicons.com/ to find the exact slug, e.g. microsoft-onedrive)
   b. https://cdn.jsdelivr.net/gh/selfhst/icons/svg/<slug>.svg
   c. https://cdn.simpleicons.org/<slug>
   d. The service's official brand or press kit
2. Download the file with `curl -fsSL`. Never write, draw, trace or retype SVG paths yourself.
3. Never create a placeholder: no initials, letters, <text>, generic shapes or colored squares. No <image> or embedded base64 either.
4. If no source has it, leave the node unfinished, open no PR for it, and ask me for a file.
5. Render each SVG to PNG and look at it. Confirm it is this exact product (not a parent company, sibling product or similarly named service), is not clipped or blank, and is visible on light and dark backgrounds. Prefer the square symbol over a wide wordmark.
6. Save as packages/<name>/<name>.svg, list it in "files" in package.json, and load it through src/icon.ts as gmail does.
7. Report a table: node, source URL, visual check result.

## README rules

Every package needs README.md, at least as detailed as packages/gmail/README.md:
- Title, logo <img> (48x48, raw GitHub URL), one-paragraph summary
- Install
- Nodes: each node and its ID, every resource and operation
- Behavior notes: required fields and formats, an example for search or filter syntax, pagination, output shape, binary data, destructive operations, API limits
- Triggers, if any: how they work, options, first-run behavior
- Credentials: each type and ID, every field, which are secret, required scopes, numbered setup steps
- License: AGPL-3.0-only

Document only what the code does. Check every operation against the source. Write in short, plain sentences.
Also add each package to the Nodes list in the root README.md, in alphabetical order.

## Quality rules

Before any PR, these must pass: pnpm run lint, check-types, test, build, check-labels, catalog (after build; do not commit the changed catalog.json).
Also fail the node if README.md is missing, or if `grep -E "<text|<image" packages/<name>/*.svg` matches.

## Git and PRs

- One branch and one PR per node: branch feat/add-<name>-node, commit "feat(<name>): add <Label> node".
- No model or tool attribution anywhere: no Co-Authored-By, no "Generated with", no session links, in commits or PRs.
- Open the PRs, report them with CI status, then stop. Do not merge or tag until I say so.

## Release (only after I confirm the PRs are merged)

- Never batch-tag or tag HEAD. For each package, find the commit that introduced it:
  git log --diff-filter=A --format=%H -- packages/<dir>/package.json | tail -1
- Tag that exact commit as <dir>@<version>, matching packages/<dir>/package.json.
- Before pushing, verify that `git show --name-only <dir>@<version>` includes the package and that the message matches its add commit.
- Push one tag, wait for its publish.yml run to succeed, then do the next. If a run fails, stop and tell me.
- If a tag already exists, skip it. Never move or force-push a published tag unless I ask.
- Report a table: package, tag, target commit, publish run status.

## 1. Environment

- Node.js v26.15.1
- pnpm 12.31.0

## 2. Installation

```command
$ npm install --global spreen-bump
```

Or run it without installing: `npx --package spreen-bump bump-node`.  
Requires Node.js 22.18 or later.

For development, install the dependencies with pnpm:

```command
$ pnpm install
```

## 3. Execution

Run the commands from the repository root.  
`runtime` bumps the pinned Node.js version and every documented copy of it:

```command
$ bump-node runtime --body pr_body.md
Bumped Node.js v26.15.0 -> v26.15.1 in:
  .node-version
  SECURITY.md
  npm/README.md
```

`packages` updates pnpm and the packages of a `package.json`:

```command
$ bump-node packages --directory npm --body pr_body.md
```

It runs `pnpm self-update` and `pnpm update`, so every package stays within the range in `package.json`; major upgrades stay manual.  
Build scripts of new dependencies are never approved: decide on them yourself with `pnpm approve-builds`.

|Option |Description |
|:-|:-|
|`--body PATH` |Write the pull request description to PATH |
|`--label LABEL` |Ecosystem in the workflow name the description quotes |
|`--directory DIR` |`packages`: directory that holds `package.json` and `pnpm-lock.yaml` (default: `.`) |
|`--skip-toolchain` |`packages`: leave pnpm as installed |
|`--report-only` |`packages`: describe the changes already in the working tree without installing anything |

As a library (ES modules, with type definitions):

```ts
import { Client, Repository, RuntimeUpdate } from 'spreen-bump';

const update = new RuntimeUpdate({ repository: new Repository('.'), client: new Client() });
await update.run();
if (update.isChanged) console.log(update.old, update.new, [...update.changes.keys()]);
```

## 4. Unit Test

```command
$ pnpm test
```

## 5. Static Code Analysis

```command
$ pnpm lint
```

## 6. Type Checks

```command
$ pnpm typecheck
```

## 7. Build & Release

```command
$ pnpm pack
$ npm install --global ./spreen-bump-2.0.0.tgz
```

Releases are tagged `npm-vX.Y.Z`; update [CHANGELOG.md](https://github.com/hayat01sh1da/spreen-bump/blob/master/CHANGELOG.md) with every release.

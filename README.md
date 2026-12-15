# xit-action

![CI](https://github.com/MatyiFKBT/xit-action/actions/workflows/ci.yml/badge.svg)
![Check dist](https://github.com/MatyiFKBT/xit-action/actions/workflows/check-dist.yml/badge.svg)

Github Action to sync your [xit](https://github.com/jotaen/xit) file with your repo's project.

## Prerequisites

Create a file in the root of your repository called `todos.xit`.

## Usage/Examples

See [action.yml](action.yml)

Basic:

```yml
on:
  push:

jobs:
  sync-todos:
    runs-on: "ubuntu-latest"
    name: Sync .xit file to Default project
    steps:
      - name: Sync todos
        uses: MatyiFKBT/xit-action@v1
        with:
          repo: ${{ github.event.repository.name }}
          token: ${{ secrets.GITHUB_TOKEN }}
          path: tasks.xit # defaults to todos.xit
```

### Example

[todos.xit](todos.xit)

```
[@] this is ongoing
[ ] do this
[x] this is done
```

Github Project

```
TODO add screenshot
```

## Development

This project uses [Bun](https://bun.sh) for dependency management, testing and bundling.

```bash
bun install
bun run typecheck
bun run lint
bun test
bun run build
```

Run everything with:

```bash
bun run check
```

## Publishing a New Release

1. Update the version in `package.json` (for example `1.1.0`).
1. Commit the changed source and rebuilt `dist/` directory.
1. Run the release helper:

   ```bash
   ./script/release
   ```

The script validates that the entered tag (for example `v1.1.0`) matches
`package.json`, creates the immutable release tag, updates the moving major tag
(for example `v1`), and pushes the tags. For a new major version it also
creates a `releases/v#` branch. After pushing, create a GitHub Release for the
new tag.

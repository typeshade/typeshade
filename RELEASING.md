# Releasing `typeshade`

Publishing is a GitHub release, or for `@typeshade/mcp` alone a pushed tag (§8). Creating the release runs
[`.github/workflows/publish.yml`](.github/workflows/publish.yml), which re-runs every CI gate,
installs from the committed lockfile with the pinned Node and Bun versions,
builds, rewrites the manifest onto `dist/`, proves the packed tarball installs and imports, and
uploads it to npm with a provenance attestation. There is no manual `npm publish`, and no
credential on anyone's machine.

One release publishes four packages: `typeshade` first, then `@typeshade/cli` (`packages/cli/`,
change 0204), which installs the `typeshade` command, with the same version, then `@typeshade/mcp`
(`packages/mcp/`, change 0212) and `@typeshade/prettier-plugin` (`packages/prettier-plugin/`,
change 0197), each with a version of its own. Before the first release, the owner registers
the trusted publisher of each of those three packages (§0).

The manifest rewrite also stamps `buildInfo.revision` in `dist/src/core/build-info.js`
(change 0083). It uses the exact revision only when Git establishes this repository's clean
root and the successful build receipt matches that revision and the emitted tree. A stale or
modified artifact cannot acquire a clean source revision. Modified or unstamped source reports
`null`; source imports remain unstamped. Run the build before packaging. The stamp is written before `package.json` changes shape. It identifies
the runtime source, independently of a program's `Pack.compiler` or a benchmark catalog.

**npm cannot un-publish a version.** A bad upload burns that version number permanently and the
next release has to be the one after it, with an explanation. That is why the gates run twice
and why the dry run below is worth the four minutes.

---

## 0. Authentication

**Before the first release, do "The second package", "The third package" and "The fourth package" below.** For `typeshade` itself, only check one
setting on the token. The
repository secret `NPM_ACCESS_TOKEN` exists and the workflow writes it to `.npmrc`; §1 is where
the work starts. This section is for changing that later.

### What is configured today

|                   |                                                                                                                                                                                                                                                                                                               |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Secret            | `NPM_ACCESS_TOKEN`, **already set** in Settings → Secrets and variables → Actions. A repository secret of that name takes precedence over an organization secret of the same name.                                                                                                                            |
| Token             | A granular token scoped to the `typeshade` package, **Read and write**, with **Bypass two-factor authentication** on. Without the bypass the first publish is refused with `E403 ... granular access token with bypass 2fa enabled is required to publish packages`.                                          |
| Publishing access | The package's setting on npmjs.com (Settings → Publishing access) stays at the option that accepts a granular token with bypass 2FA. The stricter option refuses the token, the one credential that a release has not yet replaced.                                                                           |
| Used by           | `.github/workflows/publish.yml`, written to `.npmrc` immediately before `npm publish`                                                                                                                                                                                                                         |
| Rotation          | On expiry, generate a new token with the same scope, permission and bypass, and update the secret under the same name                                                                                                                                                                                         |
| Deadline          | **January 2027**: npm stops accepting tokens that bypass 2FA for publishing ([GitHub changelog](https://github.blog/changelog/2026-07-31-restricting-npm-bypass-2fa-granular-access-tokens/)). Until trusted publishing works for this repository (below), a release after that date has no route through CI. |

**Which credential published a version is recorded by the registry, not by the workflow log.**
For each version in `https://registry.npmjs.org/typeshade`, `_npmUser` names the token's account
when a token published it, and is `GitHub Actions`, with a `trustedPublisher` entry, when trusted
publishing did. npm (≥ 11.5.1; the publish job uses the npm that ships with the Node of `.node-version` and only
checks that it is new enough) attempts the OIDC exchange before it
reads the token, whether or not a token is configured, and falls back to the token without a
word; the exchange's outcome is logged only at `--loglevel verbose`
([npm/cli#9923](https://github.com/npm/cli/issues/9923)). The workflow's dry run runs at that
level and copies npm's `oidc` lines into the job summary, so the dry run is where to see it.

### Trusted publishing: registered, exchange succeeds, not yet validated

npm exchanges the workflow's OIDC identity for a short-lived publish credential, so there is no
token to store, leak, or rotate. It is the better end state.

**The publisher is registered** (2026-12-06: GitHub Actions, `typeshade/typeshade`, `publish.yml`,
no environment, permissions `npm publish` and `npm stage publish`). The dry run on `main` at
`55f38476f` (run 47595799667) logged `POST .../oidc/token/exchange/package/typeshade 201` and
`npm verbose oidc Successfully retrieved and set token`: the exchange authenticates this
repository. npm shows the publisher as **Pending validation** until one publish through it, and
asked for that publish before 2026-12-08 02:02 UTC; if that passes without a publish, check the
package settings page and register it again with the steps below.

The exchange was expected to fail: npm refused it for repositories GitHub created after
2026-07-15, which receive an [immutable OIDC subject](https://github.blog/changelog/2026-04-23-immutable-subject-claims-for-github-actions-oidc-tokens/)
([npm/cli#9969](https://github.com/npm/cli/issues/9969), still open on 2026-12-06), and
typeshade/vscode-typeshade saw that refusal for `@typeshade/mcp` (typeshade/vscode-typeshade#18).
This repository (created 2026-09-07) did not see it on 2026-12-06.

**The secret stays until a real release confirms it**: the registry record of that version must
show `trustedPublisher` (§5). Deleting the secret before then leaves the workflow with no proven
credential, and a failed exchange would fail the release after the tag is pushed. To register the
publisher again:

1. Sign in to npmjs.com as the package maintainer (`su.noh`).
2. Go to <https://www.npmjs.com/package/typeshade> → **Settings** → **Trusted publisher**.
3. Choose **GitHub Actions** and fill in:
   - Organization or user: `typeshade`
   - Repository: `typeshade`
   - Workflow filename: `publish.yml`
   - Environment: leave empty
   - Allowed actions: check **Allow npm publish**. npm always allows `npm stage publish`, and
     direct publishing is off by default; the workflow runs `npm publish`. Leave **Allow npm
     dist-tag** off.
4. Save, and confirm with the account's second factor. Keep `NPM_ACCESS_TOKEN`.

When a released version's registry record shows `trustedPublisher`, delete the secret and move
the package's publishing access to the stricter option; dispatch the dry run (§2) afterwards and
check that its summary still shows the exchange succeeding.

Two things will break trusted publishing silently once it works: **renaming `publish.yml`**
invalidates the registered publisher until you re-register it, and it needs **npm ≥ 11.5.1**: the
publish job installs nothing, uses the npm that ships with the Node of `.node-version`, and stops
below that version.

### The second package: `@typeshade/cli`

The token above is scoped to `typeshade`, so it cannot publish `@typeshade/cli`, and npm stops
accepting such tokens in January 2027. `@typeshade/cli` publishes through trusted publishing
only. A publisher is registered on the page of a package that exists, so the owner published the
placeholder `0.0.0` of `@typeshade/cli` on 2026-12-23 (`npm publish --access public` of a directory
that held only a `package.json`). Do not publish it again. npm's staged publishing added a version
`0.0.0-stage`, which holds npm's own notice. It is not `latest`, and it needs no action.

The publisher is not registered yet. A new one expires when no publish validates it within 2 days,
so the owner registers it when the first release is ready to go out:

1. Sign in to npmjs.com as the maintainer of the `@typeshade` scope (`su.noh`).
2. Open <https://www.npmjs.com/package/@typeshade/cli> → **Settings** → **Trusted publisher**.
3. Register it with the fields of the steps above (`typeshade/typeshade`, `publish.yml`, no
   environment, **Allow npm publish**).
4. Read the page again. npm can show the publisher as **Pending validation** with a date for the
   first publish, as it did for `typeshade`. Register it again if the date passes.

The workflow stops before it publishes anything when npm does not return one of the packages that
have no token. It
cannot read whether the publisher is registered: the dry run (§2) shows npm's `oidc` lines for
each package, so read them before the release.

### The third package: `@typeshade/mcp`

`@typeshade/mcp` has no token: `NPM_ACCESS_TOKEN` covers `typeshade` only, so it publishes through
trusted publishing alone. npm allows up to 10 publishers for one package. A connection cannot be
edited, and a new one expires when no publish validates it within 2 days
([npm docs](https://docs.npmjs.com/trusted-publishers), read 2026-12-23). The package's publisher
still names `typeshade/vscode-typeshade`. The owner does these steps, and only when the `0.3.0` tag
is ready to push:

1. Sign in to npmjs.com as `su.noh`.
2. Open <https://www.npmjs.com/package/@typeshade/mcp/access>.
3. Under **Trusted publisher**, click **Add trusted publisher**.
4. Choose **GitHub Actions**.
5. Enter `typeshade` as the organization.
6. Enter `typeshade` as the repository.
7. Enter `publish.yml` as the workflow filename.
8. Leave the environment empty.
9. Check **Allow npm publish**.
10. Save, and confirm with the second factor.
11. Say so in the conversation.

Then the orchestrating session does these:

1. Run the dry run of `publish.yml` with the path `mcp` (§2). Compare the commit that its summary
   names with the commit to tag.
2. Push the tag (§8).
3. When `0.3.0` shows `trustedPublisher` in the registry, tell the owner to delete the connection
   for `typeshade/vscode-typeshade` and `publish-mcp.yml`. The deletion cannot be undone; a new
   connection replaces it.

A dry run that shows a refused exchange means the registration steps again.

### The fourth package: `@typeshade/prettier-plugin`

It has no token either. The owner published its placeholder `0.0.0` on 2026-12-23, and npm added
`0.0.0-stage` to it too. The publisher is not registered yet. The owner registers it with the steps
of "The second package", on <https://www.npmjs.com/package/@typeshade/prettier-plugin>, when the
first release is ready to go out.

### Rotating or re-creating the token

npmjs.com → your avatar → **Access Tokens** → **Generate New Token** → **Granular Access
Token**, scoped to the `typeshade` package only, permission **Read and write**, **Bypass
two-factor authentication** on, with the shortest expiry you are willing to renew. Not a classic
"Automation" token scoped to every package you own. Add it under **Settings → Secrets and
variables → Actions** as `NPM_ACCESS_TOKEN`; the workflow uses it on the next run.

### What the package already is

Reserved by the owner on 2026-09-07 as a `0.0.0` placeholder: maintainer `su.noh`, homepage
`https://typeshade.dev`, MIT. The scope `@typeshade` is the same owner's and `@typeshade/core`
is a second placeholder held for a possible future split, and **nothing is published to it**.

`@typeshade/cli` and `@typeshade/prettier-plugin` hold only their placeholders of 2026-12-23 (§0)
until the first release.

---

## 1. Prepare the release commit

**0.1.0 is the first real release.** Before it, register the publishers of `@typeshade/cli`,
`@typeshade/mcp` and `@typeshade/prettier-plugin` (§0), and
check that the token bypasses 2FA (§0).

1. Choose the version by Rule 13.9 (§7): read `## [Unreleased]` in `CHANGELOG.md`. If any
   entry is breaking (the `#### Breaking` headings and `### Removed` list them), the next version is
   the next minor (`0.N.0`; the next major from `1.0.0`); otherwise it is the next patch. Then set
   it. Edit `package.json` by hand, or:

   ```bash
   npm version 0.1.0 --no-git-tag-version
   ```

   `--no-git-tag-version` matters: the tag is created in step 3, on a commit that is already on
   `main`, not by npm on your working copy.

   Set `version` and `peerDependencies.typeshade` in `packages/cli/package.json` to the same
   number (`packages/cli/src/bin.test.ts` holds them equal).

   Set a new version of `@typeshade/mcp` (§8, steps 1 and 2) when npm holds the version in
   `packages/mcp/package.json`. The release builds it from this commit, and it stops with nothing
   uploaded when npm holds that version with other content.

   The same holds for `@typeshade/prettier-plugin` and `packages/prettier-plugin/package.json`: set a
   new version there when the plugin changed since the version that npm holds.

   Set `VERSION` in `src/core/version.ts` to the same number. A manifest records it as the
   compiler that wrote it (change 0025), and `src/core/manifest.test.ts` holds the two equal.

2. Move the `## [Unreleased]` entries in `CHANGELOG.md` under a new heading for the version,
   `## [X.Y.Z] - YYYY-MM-DD` with the release date, and leave `## [Unreleased]` in place, empty,
   for what comes next. Do the same with the full text: rename `docs/changelog/unreleased.md` to
   `X.Y.Z.md` in that directory, give it the new heading, and start a new `unreleased.md` with the
   heading `## [Unreleased]`. `src/changelog.test.ts` checks the headings of both and, for a release
   with a `### Changed` or `### Removed` entry, the minor bump. The generated monorepo-era
   history lives in `docs/HISTORY.md`, so do not touch it.

3. Run the gates locally: the same ones CI runs (`AGENTS.md#tests`). The workflow runs them
   too, but finding a failure here costs a commit and finding it there costs a release:

   ```bash
   bun install --frozen-lockfile
   bun run build
   bun run lint
   bun run format:check          # bun fmt, then the shader-source semicolons
   bun run test
   bun run gate:compile          # needs Chromium once: ./node_modules/.bin/playwright install --only-shell chromium
   bun run gate:journeys         # after build: the packed tarball, installed and used
   bun run bake:api-surface      # must produce no diff
   ```

4. Look at what would ship. This rewrites `package.json` in your working tree. The message
   says so, and `git checkout -- package.json` puts it back:

   ```bash
   bun run manifest:publish              # preview the published manifest; no files written
   bun scripts/publish-manifest.ts --write
   npm pack --dry-run
   npm pack ./packages/cli --dry-run
   (cd packages/mcp && bun run build) && npm pack ./packages/mcp --dry-run
   (cd packages/prettier-plugin && bun run build) && npm pack ./packages/prettier-plugin --dry-run
   git checkout -- package.json
   ```

5. Open a pull request with the version bump and the changelog entry, and merge it.

---

## 2. Dry run (recommended for the first release)

From the **Actions** tab → **publish** → **Run workflow**, with `dry_run` left checked, and `path`
set to `release` (all four packages) or `mcp` (`@typeshade/mcp` alone). It runs every gate,
builds, packs, installs the tarballs into scratch projects and tests them, compares each tarball
with npm, then calls `npm publish --dry-run --loglevel verbose` for each tarball that npm lacks and
publishes nothing. The job summary reports the commit, each tarball's size and SHA-256, and npm's
`oidc` lines: whether trusted publishing would have authenticated the upload (§0). A run that
uploads rehearses the same way first, and stops with nothing published when npm refuses a dry run,
or did not authenticate a package other than `typeshade`, the one that has a token. The `release-candidate`
workflow artifact retains those tarballs. The publish job verifies each checksum and passes the
tested tarball to npm, so npm does not repack the working directory.

A dry run from a branch warns that the commit is not on `main`. A manual run with `dry_run` cleared
uploads only from the tag of its path.

A dry run on `main` before tagging tells you the pipeline works without spending a version
number. It fails when npm already holds a version of the tree with other content.

### The first run, 2026-09-24

The checklist was run once for real, with nothing published, for roadmap item 25:

| Step                               | Result                                                                                                                                                                                                                                |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| §1 step 3, locally on `cd3a70a`    | build, lint and format pass; `bun run test` 6143 passed; the compile gate 118 examples, 0 failures; the journeys 8 runs, all pass; `bake:api-surface` no diff                                                                         |
| §1 step 4, locally                 | 18 of 18 entry points in `dist/`; `npm pack` 3.2 MB, 12.4 MB unpacked, 1425 files; the tarball, installed on Node 22, imports all eight runtime subpaths and `compile()` emits WGSL                                                   |
| §2, the workflow (run 35946535643) | every `verify` job and the pack job pass; "Publish to npm" skipped. npm 12.1.0 tried the OIDC exchange first, got `404 ... OIDC token exchange error - package not found` (npm/cli#9969, §0), and would have published with the token |

It found two things, both fixed: §0 told the owner to delete the token that is the one working
credential (#227), and step 3 above listed fewer gates than CI runs (it lacked the lint, the
format check and the journeys).

---

## 3. Tag and release

The tag must be `v` + the exact `package.json` version, or the workflow stops before publishing
and says so.

```bash
git checkout main && git pull
git tag v0.1.0
git push origin v0.1.0
```

A release tag must not begin `mcp-`: the release path runs nothing for such a tag (§8).

Then create the release on GitHub, under **Releases → Draft a new release**, choosing the tag
you just pushed, and publish it. ("Publish release" is the button that starts the workflow; saving
a draft does not.)

You can also create the tag from the release form itself, in which case the `git tag` /
`git push` above are unnecessary.

---

## 4. What the workflow does

| Step                                                 | What it is for                                                                                                                                                                                                                                                                                             |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `verify`                                             | Calls `ci.yml`: type check, the full unit suite, and the compile gate (every example emitted and compiled by Tint and a real WebGL2 context). Not a copy of CI; the same file. The job `pack` and the job `publish` wait for it.                                                                           |
| the commit                                           | Both jobs check out `github.sha`, the commit that `verify` tested. Both paths check out the whole history and stop, with nothing published, when `main` does not hold the commit, or when the tag of an upload no longer names it. A dry run only warns about `main`.                                      |
| the packages exist                                   | Release path only. Stops, with nothing published, when npm does not return a package that has no token (§0). A dry run only warns.                                                                                                                                                                         |
| tag check                                            | `scripts/publish-target.ts`. A release tag must be `v$(package.json version)` and `packages/cli` must have the same version. An `mcp-v` tag must be `mcp-v` and the version of `packages/mcp`.                                                                                                             |
| `@typeshade/mcp`                                     | Builds and packs it, installs the tarball into an empty directory, and runs `server.test.ts` and `native-program.test.ts` against that copy under Node.                                                                                                                                                    |
| `@typeshade/prettier-plugin`                         | Release path only. Builds and packs it, installs the tarball and Prettier 3 into an empty directory, and runs `installed.test.ts` there: the `prettier` command formats a decorated shader.                                                                                                                |
| `bun run build`, `publish-manifest.ts --write`       | Release path only. Emits `dist/`, then rewrites `main`, `types`, `exports` and `sideEffects` onto it, derived from the repository's own `exports` map; exits non-zero naming any entry point the build did not produce.                                                                                    |
| tarball check                                        | Release path only. Installs the `typeshade` and `@typeshade/cli` tarballs into a scratch project, runs `typeshade check`, imports every runtime subpath **read back out of the published `exports` map** (`./shade` is types-only and skipped), and compiles a small `"use typeshade"` program through it. |
| `release-candidate`                                  | The tarballs, as an artifact. The job `publish` installs nothing and downloads them.                                                                                                                                                                                                                       |
| `scripts/publish-plan.ts`                            | Takes exactly four tarballs on the release path and one on the `mcp` path, and compares each with npm before the first upload. Skips one that npm holds with the same content, and stops the whole run when npm holds a version with other content, or does not answer.                                    |
| `scripts/publish-rehearse.ts`                        | Runs `npm publish --dry-run --loglevel verbose` for every tarball to upload. Stops on a refusal, and, when uploading, on a package other than `typeshade` that the OIDC exchange did not authenticate. The job then checks that the tag still names the commit.                                            |
| `npm publish <tarball> --provenance --access public` | Uploads the tested tarballs in the order `typeshade`, `@typeshade/cli`, `@typeshade/mcp`, `@typeshade/prettier-plugin`, each with a provenance attestation linking it to this workflow run and commit.                                                                                                     |

---

## 5. Verify on the registry

```bash
npm view typeshade version          # 0.1.0
npm view typeshade dist.tarball
npm view typeshade exports          # every subpath must point under ./dist/
npm view @typeshade/cli version     # the same version
npm view @typeshade/mcp version     # the version of packages/mcp
npm view @typeshade/prettier-plugin version  # the version of packages/prettier-plugin
```

Then install it somewhere clean and use it:

```bash
mkdir /tmp/check && cd /tmp/check
echo '{"name":"check","version":"1.0.0","private":true,"type":"module"}' > package.json
npm install -D typeshade @typeshade/cli
printf '"use typeshade";\nexport function f(x: f32): f32 { return x * x; }\n' > f.shade.ts
npx typeshade check f.shade.ts
node --input-type=module -e "
  const { compile } = await import('typeshade')
  const r = compile('\"use typeshade\"\nexport function f(x: f32): f32 { return x * x }\n')
  console.log(r.diagnostics.length, 'diagnostics')
  console.log(r.wgsl)
"
```

The package page should show the **Provenance** panel with this repository and the workflow run.
Its absence means `--provenance` did not take effect. The release is still valid, but worth
looking into before the next one.

Last, re-pin the site: `apps/typeshade` of `typeshade/web` vendors the compiler, and its guide links
to <https://www.npmjs.com/package/typeshade>.

---

## 6. When something goes wrong

| Symptom                                                                       | What happened, and what to do                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `release tag 'vX' does not match package.json version 'Y'`                    | The tag and the manifest disagree. Nothing was published. Delete the tag and the release, fix whichever is wrong, and cut it again.                                                                                                                                                                                                                                                                                                                                      |
| `403 Forbidden` / `You cannot publish over the previously published versions` | That version is already on the registry. npm never allows it to be replaced. When this run or an earlier attempt of it uploaded the version, do not bump: wait until `npm view <name>@<version>` shows it, and run the failed job again, which skips it. When something else published it, bump to the next patch and release that.                                                                                                                                      |
| `ENEEDAUTH`, or a 401 on publish                                              | Neither credential worked. If `NPM_ACCESS_TOKEN` is set, it has expired or lost its scope, so rotate it (§0). If it was deleted, trusted publishing did not authenticate: re-create the secret, and check the registered publisher (§0). For every other package only the publisher counts.                                                                                                                                                                              |
| `E403 ... granular access token with bypass 2fa enabled is required`          | The token does not bypass 2FA, or the package's publishing access refuses tokens. Nothing was uploaded. Re-create the token with the bypass on (§0).                                                                                                                                                                                                                                                                                                                     |
| The rehearsal or a dry run shows the OIDC exchange refused                    | The exchange succeeded for `typeshade` on 2026-12-06 (§0), so a refusal is a fault. The token still publishes `typeshade`, and it cannot publish another package: an upload stops there with nothing published. The most common causes are a publisher that is not registered or whose validation date passed, a workflow filename registered on npmjs.com that no longer matches, or npm older than 11.5.1. All are in §0.                                              |
| `Every package without a token must exist on npm` failed                      | Nothing was published. Publish the placeholder and register the publisher (§0), then run the release again.                                                                                                                                                                                                                                                                                                                                                              |
| One package published and a later one did not                                 | Half a release. npm does not replace a published version, but the workflow skips a package whose version npm already has with the same content. Fix the cause, usually the trusted publisher (§0), then run the failed job again.                                                                                                                                                                                                                                        |
| A run that an `mcp-v` tag started failed                                      | When the cause is outside the commit (the publisher, npm or GitHub out of service, a version npm does not show yet), fix it and run the failed job again: it uploads the same tarball. When the cause is in the commit and `npm view @typeshade/mcp@<version>` shows nothing, fix it on `main`, delete the tag (`git push origin :refs/tags/mcp-v<version>`), then tag the fixed commit and push. Do not delete the tag of a version that npm has: release the next one. |
| A gate failed in `verify`                                                     | Nothing was built or uploaded. Fix it on `main`, delete the tag and the release, and cut it again from the fixed commit.                                                                                                                                                                                                                                                                                                                                                 |
| The tarball check failed                                                      | An entry point does not resolve from the packed package. Nothing was uploaded. `scripts/publish-manifest.test.ts` D3 and D4 cover this case locally, so run `bun run build && bun run test` and they should reproduce it.                                                                                                                                                                                                                                                |

## 7. Versions and deprecations

Two design rules govern what a version number promises. This section is their procedure; the
rules themselves are in `docs/language-design.md` and win where the two disagree.

**Rule 13.9, the version.** Semantic Versioning 2.0.0, with the minor as the breaking position
before `1.0.0`: a breaking change ships only in a new `0.N.0`, and a `0.N.P` only fixes and adds,
so a `^0.N.0` range never pulls in a break. From `1.0.0`, only a major breaks. A change is
breaking when an upgrade can make a program that worked stop working or work differently: a
program `compile()` or the editor accepted is refused, a program computes a different value on a
target or on the oracle, an export in `src/__api__/surface.md` is removed or reshaped, an
escape hatch Rule 11.17 names is removed, or what it accepts is narrowed, or the `typescript`
peer range narrows. It is not breaking when the emitted text moves and the values
do not, when a warning is added, when a program is newly refused that Tint or WebGL2 already
refused, or when a target or the oracle is fixed to compute what WGSL defines (a `### Fixed`
entry that names the old result). Every breaking entry names the edit an author makes to migrate.

**Rule 13.10, the deprecation window.** A program that stops compiling says so, with its fix. A
program that compiles to something else says nothing, and the shader is the place a silent
change is hardest to see. So a change of meaning ships in two steps:

1. **Warn, in an official release.** The new meaning is reported as a `category: 'warning'`
   diagnostic behind the opt-in option, `compile(src, { deprecations: true })` and
   `typeshade check --deprecations`, naming the edit that keeps today's meaning. The emitted
   bytes are identical with the option on and off. A consumer turns the option on in CI, sees
   every line the change will move, and edits them at their own pace. The release's CHANGELOG
   names the warning and the release that will change the default.
2. **Change the default, no earlier than the next breaking release** after the one that warned:
   the next minor before `1.0.0`, the next major after it. A `### Changed` entry names the old
   meaning, the new one and the one-line edit that keeps the old; every example golden is
   re-baked and reviewed line by line; the warning and its code are retired.

The window is counted in official releases (Rule 13.9: a version of `typeshade` on npm other than
`0.0.0`, with no prerelease part), not in commits on `main`: a warning that never reached npm
warned nobody. A meaning that no official release carried owes no window (OD-6). Do not compress it because the change looks small: the size of the
diff is not the size of the breakage. From `1.0.0` a removal takes the same window: a spelling
warns under the same option, and an export carries `@deprecated` in its JSDoc naming its
replacement for one minor before the major that removes it. Before `1.0.0` a removal is a loud
break the refusal itself explains, so it needs a minor and a migration line, not a window.

**Open windows.** None. Each open window is a row here until its flip lands.

The one window that was open, the `i32` default of an integer-written literal in an unannotated
declaration (#148, `TS8053`), is closed. Change 0134 replaced that default: the compiler infers <!-- doc-refs: skip — a retired code, named as retired -->
a number's type from its uses and chooses `f32` where nothing decides (OD-7). No official
release carried the warning, so the change owed no window (OD-6), and `TS8053` is retired. <!-- doc-refs: skip — a retired code, named as retired -->

---

## 8. Releasing `@typeshade/mcp` by itself

**Standing approval.** On 2026-12-23 the orchestrating session showed the owner change 0212 and its
recommendations and asked whether to release `@typeshade/mcp` to npm at the agent's own judgement.
The owner answered: "네 추천대로 진행해주세요" (English: yes, go ahead as recommended). So a release
of `@typeshade/mcp` by the cadence below needs no further approval. Each one is reported to the
owner after it. A published version stays.

**Cadence** (change 0212, D4). The orchestrating session releases:

- when the language that `main` accepts differs from the last release (a merged change with a new
  rule, form, code or name), at most once a week;
- and also with each compiler release (§1).

A fix of the server alone is not in this trigger. A release for one needs the owner's word.

`@typeshade/mcp` has its own version number (`typeshade` publishes 0.1.0 first, OD-15), and each
release of it bundles the compiler of its commit.

1. Set the new version in `packages/mcp/package.json` and `packages/mcp/.claude-plugin/plugin.json`
   (`packages/mcp/src/manifest.test.ts` holds them equal).
2. Add a `CHANGELOG.md` entry, open a pull request, and merge it.
3. Run the dry run of `publish.yml` with the path `mcp` from `main` (§2). Compare the commit that
   its summary names with the commit to tag, and run it again if they differ.
4. Tag the commit and push the tag. **Pushing the tag is the publish, and it cannot be undone.**

   ```bash
   git tag mcp-v0.3.0 <commit>
   git push origin mcp-v0.3.0
   ```

5. Verify with `npm view @typeshade/mcp version`. npm shows a new version some minutes after the job
   ends, and its tarball later still. The registry record must show `trustedPublisher`.
6. Report the release to the owner.

The first release also needs the registration of the trusted publisher (§0). A GitHub release that
creates an `mcp-v` tag raises both events: the release path runs nothing and the tag publishes.

Nothing in this file publishes anything by itself. Every path to the registry goes through a
release you create or a tag you push.

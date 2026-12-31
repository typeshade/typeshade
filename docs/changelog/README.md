# The full text of the changelog

[`CHANGELOG.md`](../../CHANGELOG.md) has one line for each change, and it ships in the npm package.
This directory has the full text of the entries, and it does not ship.

| File            | What it holds                                               |
| --------------- | ----------------------------------------------------------- |
| `unreleased.md` | The full text of the changes after the last version heading |
| `X.Y.Z.md`      | The full text of that version, unchanged after the release  |

## Write an entry

1. Write one line under `## [Unreleased]` of `CHANGELOG.md`, below the heading of its kind and of
   its area. Say what a user of the package sees, and end with the references:
   `(change 0230, #3391, §26)`.
2. Put a breaking change (Rule 13.9) under one of the `#### Breaking` headings, and name the edit
   that an author makes to migrate.
3. When the change alters the surface (Rule 13.8), write its full text in `unreleased.md` too, below
   the heading of the same kind. Begin it with the words of the line, in bold. Then give what an
   author can write, what each target emits, what is refused and how, and what was measured.
4. When no user of the package sees the change (a test, a refactor, a bundle ceiling), write no line
   in `CHANGELOG.md`. A record that a rule asks for goes in `unreleased.md`.

`src/changelog.test.ts` fails an entry of `CHANGELOG.md` that has more than one line or more than
400 characters, a heading that a version has twice, and a version with no full text here.

## Merge a branch that wrote a long entry

A branch from before this directory has its long entry in `CHANGELOG.md`, and the merge conflicts.

1. Take the `CHANGELOG.md` of `main`.
2. Move the long entry of the branch to `unreleased.md`.
3. Write its line in `CHANGELOG.md`.

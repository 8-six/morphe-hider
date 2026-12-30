# Instructions for agents

This repository contains one KernelSU module, `morphe_hider`. It hides the modules that Morphe adds to the module list. `README.md` gives the folders. `docs/SCOPE.md` gives the mechanism and the reason for each decision. Read `docs/SCOPE.md` before you change the module.

## Write text

These rules apply to documents, comments, log messages, commit messages and the settings screen.

- Write in English. Obey ASD-STE100 Simplified Technical English.
- Use a maximum of 20 words in an instruction and 25 words in a description.
- Obey the [anti-slop skill](https://github.com/8-six/toolbox/tree/main/.agents/skills/anti-slop).

## Write code

- Write scripts for the busybox `ash` shell of KernelSU. Use the functions of `src/module/lib/common.sh`.
- Change only modules with `author=Morphe` and a folder name that ends in `-morphe`.
- Do not delete the `module.prop` of a module. Rename it, so that the module can return.
- Put a `?` in each variable of an `rm` path, for example `${dir:?}`. An empty variable must stop the script.
- Do not add `post-fs-data.sh`, because it can stop the boot.
- Show all modules in `uninstall.sh` and `restore.sh`. `restore.sh` runs alone, without the files in `lib`.
- Set a new option to off by default until a test on the phone is satisfactory.
- Put all options in the settings screen. Do not add an app or an icon to the launcher.
- Do not change the `id` in `module.prop`. KernelSU uses it to find the installed module.

## Do the tests

1. Run `make all lint test`. Do not use root, because the module tests refuse it.
2. If you changed the settings screen, run `make test-webui`.
3. Do a test with the real `ksud` and `inotifyd` on the phone. The PC tests use fake commands.

## Use the phone

- Get approval from the owner before you connect to the phone or restart it.
- Record the initial values before a test. Set them again after the test.
- Do not read messages, photos or accounts.

## Change the version

1. Increase `version` and `versionCode` in `src/module/module.prop` for each change to the module.
2. Add the change to `CHANGELOG.md`. The release uses this file as its notes.
3. Change the zip name in `docs/INSTALL.md`.

## Make a commit

- Write one line, without a description: `git commit -S -m "Hide the module again after a new patch"`.
- Start with a verb in the imperative. Tell the effect of the change.
- Use a maximum of 72 characters, without a period at the end.
- Do not use prefixes, for example `feat:` or `fix(watch):`.
- Do not add `Co-Authored-By`, links to sessions or names of AI tools.
- Use the name, the email address and the signing key of the owner. If the key is not available, tell the owner.

Work on `develop`. Get approval from the owner before you push to `main`, force a push or publish a release.

## Publish a release

1. Merge `develop` into `main` with a fast-forward, to keep the signatures.
2. Push a tag with the date, for example `2026.12.31`. The `Release` workflow builds, does the tests and publishes.

## Keep data private

The repository is public. Do not add phone logs, serial numbers, IMEI, telephone numbers, account data, keyboxes or firmware files.

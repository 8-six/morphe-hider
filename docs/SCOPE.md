# Module scope

How the module works, and the reason for each decision. Updated on 2026-12-30.

| Field | Value |
|:---|:---|
| Name | Morphe Hider |
| `id` | `morphe_hider` (do not change it) |
| Zip | `morphe-hider-<version>.zip` |
| Root | KernelSU and its forks |

## Why it works

Morphe makes the module `/data/adb/modules/<package>-morphe` for each app with root mount. Its scripts mount the patched APK, or redirect it with NoMount.

`ksud` uses two different rules, which were read in the source of BakaSU 4.2.0-rc3:

| Operation | Condition |
|:---|:---|
| List the modules | The folder has `module.prop` |
| Run `post-fs-data.sh` and `service.sh` | The folder does not have `disable` or `remove` |

Without `module.prop`, a module still runs but is not in the list. Morphe Hider renames the file to `module.prop.hidden`.

## Decisions

| Decision | Reason |
|:---|:---|
| Hide in `service.sh` | KernelSU has already run the first scripts, and the file is back before the user opens the manager |
| Ignore a module with `disable` or `remove` | The user can enable it or keep it only in the manager |
| Copy `restore.sh` to `/data/adb/service.d` | KernelSU does not run the scripts of a disabled module. The copy still runs, shows all modules and deletes itself |
| Keep the newest `module.prop` | Morphe writes a new one for each patch. It has the new version |
| Wait with `inotifyd` | It sleeps until a file changes. A timer would wake the phone many times |
| Wait 1 second before a module is hidden | Morphe uses the file for a moment after it writes it |
| Stop the watcher after 5 failures in sequence | A loop of failures would use the battery. The settings screen tells about it |
| Read the patch status from the rules and mounts | Morphe cannot write its status in a hidden file |
| Use the script of Morphe to patch again | It checks the version and selects NoMount or a mount. A copy of this logic would become old |
| Delete a rule with the scope of Morphe | `nm rule del` answers without an error, but keeps the rule, if the scope is different |
| Start `cli.sh` again with the busybox of KernelSU | The manager uses the shell of Android, and its `inotifyd` is different |
| Get the icons from `ksu://icon/<package>` | The manager serves them. An app without an icon gets its first letter |

Morphe closed the request for an option like this one as not planned: [issue 1734](https://github.com/MorpheApp/morphe-manager/issues/1734).

## Tests

| Test | PC | Phone |
|:---|:---:|:---:|
| Scripts of a hidden module run at boot | No | Yes, with a test module |
| Hide, show and Action button | Yes | Yes, with a test module |
| Hide again after a new `module.prop` | Yes | Yes, with a test module |
| Disable, safe mode and uninstall | Yes | No |
| Patch again, and use the original app | Yes | Yes, with a test module |
| Settings screen | Yes | No |
| An app from Morphe | No | No |

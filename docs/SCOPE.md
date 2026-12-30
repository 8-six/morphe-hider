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

## Optimization

Android keeps the compiled code of an app apart from its APK. The code has a checksum of the APK, so it is not valid for a different one. ART then reports `run-from-apk-fallback`.

| Event | Compiled by |
|:---|:---|
| Patch or mount in Morphe 2.13.0 | Morphe, with `pm compile --reset` |
| Boot | Not by Morphe. The code of the last boot stays valid. The test phone also compiles in the background |
| Boot after a system update | Android can compile the original app, before the patch |
| Night, idle and charging | Android, one time a day |
| `Pause patch` and `Resume patch` | Morphe Hider |

| Decision | Reason |
|:---|:---|
| Read the state with `pm art dump <package>` | It shows one app. `dumpsys package` shows much more and is slower |
| Compile with `-m speed` | It needs no profile. The ROM of the test phone also uses it at night |
| Do not use `--reset` | It deletes the profile of the app |
| Do not use `-f` | Without it, Android skips an app that already has this code |
| Compile again after a boot that follows `Pause patch` | The code is then for the original, and the boot patches the app |
| Wait 2 minutes after the boot | Morphe patches the apps after the boot, and other apps start at the same time |

Results on the phone, with apps from Morphe and NoMount:

- The compiler sees the APK that NoMount redirects, and the running apps use this code.
- The system has no JIT, so an app without compiled code stays slow.
- An app with an APK of 25 MB needs 16 to 18 seconds, and uses 143 MB for its code.
- After one boot, 1 of 9 apps had no compiled code. The system compiled it before Morphe patched it, found a different checksum 6 minutes later and deleted the code. `Auto-optimize` corrects this.

## Diagnostics

| Decision | Reason |
|:---|:---|
| Look for the mount in the running app | It shows the result of `Unmount modules`. The KernelSU settings only show the intention |
| Do not check the mount of a closed app | The app has its own mounts only while it runs |
| Find other modules by folder name and package variable | ReVanced uses `<package>-` as the folder name. A module that only mentions the package is not a conflict |
| Delete only the rules of Morphe modules without an APK | Other rules can belong to other modules |

## Tests

| Test | PC | Phone |
|:---|:---:|:---:|
| Scripts of a hidden module run at boot | No | Yes, with a test module |
| Hide, show and Action button | Yes | Yes, with a test module |
| Hide again after a new `module.prop` | Yes | Yes, with a test module |
| Disable, safe mode and uninstall | Yes | No |
| Pause and resume a patch | Yes | Yes, with an app from Morphe |
| Optimize an app | Yes | Yes |
| Auto-optimize | Yes | Yes. At a real boot, all apps already had code |
| Diagnostics and storage | Yes | Only the commands |
| Settings screen | Yes | No |
| Hide 9 apps from Morphe, also after a boot | No | Yes |

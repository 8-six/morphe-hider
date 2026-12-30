# morphe-hider

KernelSU module that hides the modules that [Morphe](https://github.com/MorpheApp/morphe-manager) adds to the module list, one for each app with root mount. The apps stay patched.

| Phone | System | Root | Morphe |
|:---:|:---:|:---:|:---:|
| Motorola Edge 70 Fusion | RestlessOS 17.0.0 | BakaSU 4.2.0-rc3 | 2.13.0 |

The module was tested on this phone with 9 apps from Morphe and NoMount. [docs/SCOPE.md](docs/SCOPE.md) tells how it works and what was tested.

## Functions

| Function | Effect |
|:---|:---|
| Hide | Takes the modules from Morphe out of the list, at once and after each boot |
| Auto-hide | Morphe shows the module again when it patches an app. This option hides it after about 1 second |
| Keep one app in the list | Each app has its own switch |
| Patch status | Tells if Android opens the patched app, and the reason if it does not |
| Optimization | Tells if Android has compiled the code of each app, and compiles it on request or after a boot |
| Diagnostics | Finds what can stop a patch: a different version, missing files, module conflicts, old NoMount rules and more |
| Storage | Shows the space that each app uses for its patch, original APK and compiled code |
| App list | Shows the icon, version, size and age of each patch, with a search, filters and an order |
| Actions | Opens or stops an app, clears its cache, patches it again, or uses the original app until the next boot |

The module changes only modules with the author `Morphe` and a folder name that ends in `-morphe`. It does not hide root or the patched apps from other apps. To patch without a mount that apps can find, use the `NoMount only` option of Morphe.

## Install

Follow the [install guide](docs/INSTALL.md):

1. Download the zip from [Releases](https://github.com/8-six/morphe-hider/releases).
2. Install it in the KernelSU manager.
3. Reboot.

Open the module in the manager to see the settings screen. The Action button shows the modules, and hides them again on the next press.

## Get the modules back

| Action | Result |
|:---|:---|
| Turn off `Hide modules` or press the Action button | The modules return at once |
| Disable this module in the manager | The modules return after a reboot |
| Remove this module | The modules return after a reboot |
| Start in safe mode of KernelSU | It disables all modules. They return after the next normal boot |

A module that is disabled in the manager always stays in the list, so that you can enable it again.

## Configure

Use the settings screen, or a root shell. `hide` and `watch` are on by default, and apply at once. `optimize` is off by default, and applies after a boot.

```bash
su -c 'sh /data/adb/modules/morphe_hider/cli.sh set watch 0'
su -c 'sh /data/adb/modules/morphe_hider/cli.sh set-app com.google.android.youtube 0'
```

| Command | Effect |
|:---|:---|
| `set hide <0\|1>` | Shows or hides the modules |
| `set watch <0\|1>` | Hides a module again after a patch |
| `set-app <package> <0\|1>` | Shows or hides the module of one app |
| `set optimize <0\|1>` | Compiles the patched apps without compiled code after each boot |
| `use optimize <package>` | Compiles all the code of one app |
| `use patch <package>` | Runs the boot script of Morphe again |
| `use unpatch <package>` | Uses the original app until the next boot |

The options, the state and the logs are in `/data/adb/morphe_hider`. An update keeps them.

## Limits

- Only KernelSU and its forks. Magisk and APatch were not tested, and the installer refuses them.
- Morphe writes the status of an app in the module description. It cannot do this while the module is hidden, so the settings screen reads the status itself.
- Compiled code uses storage, frequently more than the app.
- To disable or remove one Morphe module in the manager, show it first. Morphe can still remove it while it is hidden.

## Build

```bash
make
make lint test
make test-webui   # also saves screenshots, needs Playwright
```

The zip goes to `dist/`. Run `make help` for the other targets.

| Folder | Contents |
|:---|:---|
| `src/module` | What goes into the zip: scripts at the top, shared functions in `lib/`, settings screen in `webroot/` |
| `tests` | Tests that run on a PC, in a fake Android |

Do not change the `id` in `module.prop`: KernelSU would install a second module instead of updating this one.

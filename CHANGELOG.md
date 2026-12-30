# Changelog

## v1.2

- `Apps` tells if Android has compiled the code of each app. An app without compiled code can be slow
- `Optimize` compiles all the code of an app. It continues if you close the settings screen
- `Pause patch` and `Resume patch` are the new names of `Use the original app` and `Patch again`. They now compile the app when it is necessary
- `Settings > Auto-optimize`: new, off by default. Compiles the patched apps that have no compiled code
- `Diagnostics` does 11 checks, for example app versions, missing files, module conflicts and old NoMount rules
- `Storage` shows the space that the patches, original apps and compiled code use
- `Optimize all` compiles all the apps that have no compiled code
- Corrected: long package names moved the switches of the app list out of the screen
- Shorter text on all screens, and labels of one word

## v1.1

- `Apps` shows the icon, version, size and age of each patch, and tells if Android opens the patched app. It has a search and filters
- The screen of an app can open it, stop it, clear its cache, patch it again or use the original app until the next boot
- `Settings` has the order of the app list and an option for package names
- The settings screen now uses the busybox of KernelSU. Before, it could start the watcher with other commands

## v1.0

- First version. Hides the modules that Morphe adds for each app, and hides them again after a new patch
- Each app has a switch to keep its module in the list
- Settings screen with the patch status of each app, the log, a report and updates

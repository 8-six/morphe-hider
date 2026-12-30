# Changelog

## v1.1

- `Apps` shows the icon, version, size and age of each patch, and tells if Android opens the patched app. It has a search and filters
- The screen of an app can open it, stop it, clear its cache, patch it again or use the original app until the next boot
- `Settings` has the order of the app list and an option for package names
- The settings screen now uses the busybox of KernelSU. Before, it could start the watcher with other commands

## v1.0

- First version. Hides the modules that Morphe adds for each app, and hides them again after a new patch
- Each app has a switch to keep its module in the list
- Settings screen with the patch status of each app, the log, a report and updates

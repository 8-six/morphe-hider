# Install Morphe Hider

## Before you start

- The phone needs KernelSU or a fork, for example BakaSU.
- Morphe must use root mount. Without root mount, it does not add modules.

## Install

1. Download `morphe-hider-v1.2.zip` from [Releases](https://github.com/8-six/morphe-hider/releases).
2. Compare its SHA-256 with the `SHA256SUMS` file of the release.
3. Install the zip in the KernelSU manager, or with the commands below.
4. Reboot.

```bash
adb push morphe-hider-v1.2.zip /data/local/tmp/
adb shell "su -c '/data/adb/ksud module install /data/local/tmp/morphe-hider-v1.2.zip'"
```

## Check

1. Open the module list of the manager. The description of Morphe Hider must show the number of hidden modules.
2. Open the settings screen of the module. `Home` must show `Active`.
3. Patch an app in Morphe. Refresh the module list after 5 seconds. The module of the app must not be there.

## Update

Tap `Settings > Check for updates` in the settings screen, and then reboot.

## If something fails

| Problem | What to do |
|:---|:---|
| A Morphe module is still in the list | Refresh the list. Then look for a problem in `Log` |
| `Home` shows `Auto-hide stopped` | Turn `Auto-hide` off and on |
| An app opens without the patch | Read the reason in `Apps`. Open the app there and tap `Retry patch`. If this fails, use Morphe |
| You do not know the cause | Open `Home` > `Diagnostics`. It tells the problem and what to do |
| An app is slow | Look for `Unoptimized` in `Apps`. Open the app there and tap `Optimize` |
| You need a report | Tap `Settings > Report`. It has package names, but no accounts or serial numbers |

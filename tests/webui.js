// Opens the settings screen in Chromium, connected to the real cli.sh in a fake Android, checks
// every action and saves a screenshot of each screen.
//
// Usage: node tests/webui.js <module.zip> <screenshots folder>    Needs playwright and busybox.

const assert = require('node:assert');
const { execFile, spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');

const [zip, output] = process.argv.slice(2).map((file) => path.resolve(file));
const ORIGIN = 'https://mui.kernelsu.org';

// The fake Android must not run as root: 65534 is the user "nobody".
const user = process.getuid() === 0 ? { uid: 65534, gid: 65534 } : {};

const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript' };

function startBackend() {
  const backend = spawn(path.join(__dirname, 'webui-backend.sh'), [zip], {
    ...user,
    stdio: ['pipe', 'pipe', 'inherit'],
  });

  return new Promise((resolve, reject) => {
    backend.stdout.once('data', (data) => resolve({ backend, root: data.toString().trim() }));
    backend.once('exit', (code) => reject(new Error(`The backend exited with code ${code}`)));
  });
}

async function openPage(browser, root, { colorScheme = 'dark', colors = '', width = 412 } = {}) {
  const context = await browser.newContext({
    viewport: { width, height: 892 },
    deviceScaleFactor: 2,
    hasTouch: true,
    colorScheme,
  });
  context.setDefaultTimeout(8000);
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);

  const page = await context.newPage();
  page.on('pageerror', (error) => assert.fail(error));

  const webroot = path.join(root, 'data/adb/modules/morphe_hider/webroot');
  await page.route(`${ORIGIN}/**`, (route) => {
    const { pathname } = new URL(route.request().url());

    if (pathname === '/internal/insets.css') {
      const body = ':root { --window-inset-top: 36px; --window-inset-bottom: 48px; }';
      return route.fulfill({ contentType: 'text/css', body });
    }
    if (pathname === '/internal/colors.css') {
      return route.fulfill({ contentType: 'text/css', body: colors });
    }

    const file = path.join(webroot, pathname);
    return route.fulfill({ contentType: TYPES[path.extname(file)], body: fs.readFileSync(file) });
  });

  // Same interface as the manager: the name of a global object, which receives the output by lines.
  await page.exposeFunction('runInFakeAndroid', (command, callback) => {
    const env = { PATH: path.join(root, 'bin') };
    const args = ['sh', '-c', command.replace('/data/adb', `${root}/data/adb`)];

    execFile('/usr/bin/busybox', args, { ...user, env, cwd: '/' }, (error, stdout, stderr) => {
      const text = stdout.replaceAll(root, '').replaceAll(os.release(), '6.1.157-android14-BakaSU');
      const lines = (output) => output.split('\n').slice(0, output.endsWith('\n') ? -1 : undefined);
      const calls = [
        ...lines(text).map((line) => `stdout.emit('data', ${JSON.stringify(line)})`),
        ...lines(stderr).map((line) => `stderr.emit('data', ${JSON.stringify(line)})`),
        ...(error ? ["emit('error', new Error())"] : []),
        `emit('exit', ${error ? error.code : 0})`,
      ];
      page.evaluate(calls.map((call) => `${callback}.${call};`).join('\n'));
    });
  });
  await page.addInitScript(() => {
    window.ksu = {
      spawn(command, args, options, callback) {
        const animating = document
          .getAnimations()
          .some(({ effect }) => effect.pseudoElement?.startsWith('::view-transition'));
        if (animating) throw new Error('A command ran during a transition, which would stutter');

        // The manager also stops the page while it opens the root shell.
        const end = performance.now() + 150;
        while (performance.now() < end);

        window.runInFakeAndroid([command, ...JSON.parse(args)].join(' '), callback);
      },
    };
  });

  await page.goto(`${ORIGIN}/index.html`);
  await page.locator('.hero').waitFor();
  return page;
}

async function main() {
  fs.mkdirSync(output, { recursive: true });

  const { backend, root } = await startBackend();
  const browser = await chromium.launch();
  const read = (file) => fs.readFileSync(path.join(root, file), 'utf8').trim();
  const isHidden = (id) => !fs.existsSync(path.join(root, `data/adb/modules/${id}-morphe/module.prop`));

  let shots = 0;
  const shoot = async (page, name) => {
    await page.waitForTimeout(700);

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    assert.equal(overflow, 0, `${name} scrolls sideways`);

    const text = await page.locator('body').innerText();
    assert.doesNotMatch(text, /null|undefined|NaN/, `${name} shows a missing value`);

    shots++;
    const file = `${String(shots).padStart(2, '0')}-${name}.png`;
    await page.screenshot({ path: path.join(output, file) });
    console.log(`ok      ${name}`);
  };

  try {
    const page = await openPage(browser, root);
    const tap = (name) => page.getByRole('button', { name, exact: typeof name === 'string' }).click();
    const toggle = async (name) => {
      await page.getByRole('switch', { name, exact: typeof name === 'string' }).click();
      await page.waitForFunction(() => !document.querySelector('[role=switch]:disabled'));
    };
    const title = (name) => page.getByRole('heading', { name, level: 1, exact: true }).waitFor();
    const dialog = page.locator('#dialog');
    const reboot = page.locator('#reboot');
    const dialogClosed = () => page.waitForFunction(() => !document.getElementById('dialog').open);

    const cssVariable = (name, value) =>
      page.waitForFunction(
        ([key, expected]) => getComputedStyle(document.documentElement).getPropertyValue(key) === expected,
        [name, value],
      );

    await cssVariable('--primary', '#81d3dd');
    await page.getByText('3 of 3 modules hidden').waitFor();
    await page.getByText('2 of 3 active').waitFor();
    await page.getByText('Active, driver 23').waitFor();
    await page.getByText('Spotify. Not patched: v9.1.2 is installed but the patch is for v9.0.8').waitFor();
    await shoot(page, 'home');

    await tap('Apps');
    await title('Apps');
    await shoot(page, 'apps');

    await toggle('Hide Reddit');
    await page.getByText('In the module list', { exact: true }).waitFor();
    assert.equal(isHidden('com.reddit.frontpage'), false);
    assert.equal(isHidden('com.google.android.youtube'), true);
    await shoot(page, 'app-shown');

    await tap(/^YouTube/);
    await title('YouTube');
    await page.getByText('Patched, without a mount').waitFor();
    await page.getByText('Redirected with NoMount').waitFor();
    await shoot(page, 'app');
    await tap('Open Morphe');
    await page.waitForTimeout(400);
    assert.match(read('calls'), /am start -n app\.morphe\.manager/);
    await toggle(/module/);
    assert.equal(isHidden('com.google.android.youtube'), false);
    await toggle(/module/);
    assert.equal(isHidden('com.google.android.youtube'), true);
    await tap('Back');
    await title('Apps');

    await toggle(/^Hiding modules/);
    await page.getByText('Not hiding modules').waitFor();
    assert.equal(isHidden('com.google.android.youtube'), false);
    await shoot(page, 'hide-off');
    await tap('Home');
    await page.getByText('0 of 3 modules hidden').waitFor();
    await shoot(page, 'home-off');
    await tap('Apps');
    await toggle(/^Not hiding modules/);
    assert.equal(isHidden('com.google.android.youtube'), true);
    assert.equal(isHidden('com.reddit.frontpage'), false, 'the choice for one app is kept');

    await tap('Log');
    await page.getByText('com.reddit.frontpage: back in the list').first().waitFor();
    await shoot(page, 'log');
    await tap('Problems');
    await page.getByText('No problems').waitFor();
    await tap('Problems');
    await tap('Previous boot');
    await page.getByText('08:02:10').waitFor();
    await shoot(page, 'log-previous-boot');
    await tap('Copy');
    await page.getByText('Copied').waitFor();
    assert.match(await page.evaluate(() => navigator.clipboard.readText()), /12-28 08:02:10 I\/boot/);

    await tap('Settings');
    await title('Settings');
    await shoot(page, 'settings');
    await toggle(/Hide again after a patch/);
    assert.equal(read('data/adb/morphe_hider/config/watch'), '0');
    await toggle(/Hide again after a patch/);
    assert.equal(read('data/adb/morphe_hider/config/watch'), '1');

    await page.getByRole('radio', { name: 'Light' }).click();
    await cssVariable('--primary', '#006971');
    await shoot(page, 'theme-light');
    await page.getByRole('radio', { name: 'Purple' }).click();
    await cssVariable('--primary', '#6c538b');
    await page.getByRole('radio', { name: 'Dark' }).click();
    await toggle(/Black background/);
    await cssVariable('--surface', '#000000');
    await shoot(page, 'theme-black');
    await page.reload();
    await title('Morphe Hider');
    await cssVariable('--surface', '#000000');
    await tap('Settings');
    await toggle(/Black background/);
    await page.getByRole('radio', { name: 'Material You' }).click();
    await page.getByRole('radio', { name: 'System' }).click();
    await cssVariable('--primary', '#81d3dd');

    await tap(/^Report/);
    await page.locator('.report').waitFor();
    await shoot(page, 'report');
    await tap('Save');
    await page.getByText(/Saved to .sdcard.Download/).waitFor();
    const [saved] = fs.readdirSync(path.join(root, 'sdcard/Download'));
    assert.match(read(`sdcard/Download/${saved}`), /===== hider\.log\.old/);
    await tap('Back');
    await title('Settings');

    await tap(/Clear logs/);
    await shoot(page, 'clear-logs-dialog');
    await dialog.getByRole('button', { name: 'Clear' }).click();
    await page.getByText('Logs cleared').waitFor();
    assert.equal(read('data/adb/morphe_hider/logs/hider.log'), '');

    await tap(/Reset options/);
    await shoot(page, 'reset-dialog');
    await dialog.getByRole('button', { name: 'Reset' }).click();
    await page.getByText('Options reset').waitFor();
    assert.equal(isHidden('com.reddit.frontpage'), true);

    await tap(/Source code/);
    await page.waitForTimeout(400);
    assert.match(read('calls'), /am start .*github\.com\/8-six\/morphe-hider/);

    await tap(/^Check for updates/);
    await dialog.getByRole('heading', { name: 'Install v9.1?' }).waitFor();
    await shoot(page, 'update-dialog');
    await page.goBack();
    await dialogClosed();
    assert.doesNotMatch(read('calls'), /ksud module install/, 'the back gesture must cancel the update');
    await tap(/^Check for updates/);
    await dialog.getByRole('button', { name: 'Install' }).click();
    await page.getByText('Installed. Reboot to start it').waitFor();
    await reboot.waitFor();
    await shoot(page, 'update-installed');

    await reboot.click();
    await page.goBack();
    await dialogClosed();
    assert.doesNotMatch(read('calls'), /svc power reboot/, 'the back gesture must cancel');
    await reboot.click();
    await dialog.getByRole('button', { name: 'Reboot' }).click();
    await page.waitForTimeout(400);
    assert.match(read('calls'), /svc power reboot/);

    const pid = Number(read('data/adb/morphe_hider/state/watcher.pid'));
    process.kill(-pid);
    const light = await openPage(browser, root, { colorScheme: 'light', width: 360 });
    await light.getByText('Needs attention').waitFor();
    await shoot(light, 'light-watcher-stopped-360px');

    for (const id of ['com.google.android.youtube', 'com.reddit.frontpage', 'com.spotify.music']) {
      const folder = path.join(root, `data/adb/modules/${id}-morphe`);
      fs.renameSync(folder, path.join(root, `removed-${id}`));
    }
    fs.writeFileSync(path.join(root, 'data/adb/morphe_hider/config/watch'), '0\n');
    const empty = await openPage(browser, root);
    await empty.getByText('No modules from Morphe yet').waitFor();
    await empty.getByRole('button', { name: 'Apps' }).click();
    await empty.getByText(/Morphe adds a module for each app/).waitFor();
    await shoot(empty, 'no-apps');
  } finally {
    await browser.close();
    backend.removeAllListeners('exit');
    backend.stdin.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

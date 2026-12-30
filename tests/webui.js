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

  // Chromium does not know the ksu: addresses of the manager. One app has no icon.
  await page.addInitScript(() => {
    const COLORS = { youtube: '#f03', music: '#c2185b', frontpage: '#ff4500', android: '#111' };
    const source = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');

    Object.defineProperty(HTMLImageElement.prototype, 'src', {
      ...source,
      set(address) {
        const color = address === 'ksu://icon/com.spotify.music' ? null : COLORS[address.split('.').pop()];
        const image = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><circle cx="24" cy="24" r="24" fill="${color}"/><path d="M19 15l15 9-15 9z" fill="#fff"/></svg>`;
        source.set.call(this, color ? `data:image/svg+xml,${encodeURIComponent(image)}` : 'data:,');
      },
    });
  });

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
    await page.getByText('5 of 5 modules hidden').waitFor();
    await page.getByText('4 of 5 active').waitFor();
    await page.getByText('Active, driver 23').waitFor();
    await page.getByText('Not patched: v9.1.2 is installed but the patch is for v9.0.8').waitFor();
    await shoot(page, 'home');

    const names = () => page.locator('.split-item .item-title').allInnerTexts();

    await tap('Apps');
    await title('Apps');
    await page.getByText('20.51.39 · 142 MB · 2 days ago').waitFor();
    assert.deepEqual(await names(), ['Reddit', 'Spotify', 'X', 'YouTube', 'YouTube Music']);
    assert.equal(await page.locator('.app-icon.letter').count(), 1, 'an app without an icon has a letter');
    await shoot(page, 'apps');

    await page.getByRole('searchbox').fill('MUSIC');
    assert.deepEqual(await names(), ['Spotify', 'YouTube Music']);
    await shoot(page, 'apps-search');
    await page.getByRole('searchbox').fill('nothing');
    await page.getByText('No apps').waitFor();
    await page.getByRole('searchbox').fill('');
    await tap('Not patched 1');
    assert.deepEqual(await names(), ['Spotify']);
    await tap(/^Spotify/);
    await title('App');
    await page.goBack();
    await title('Apps');
    assert.deepEqual(await names(), ['Spotify'], 'the filter is kept');
    await tap('All 5');

    await toggle('Hide Reddit');
    await tap('In the module list 1');
    assert.deepEqual(await names(), ['Reddit']);
    assert.equal(isHidden('com.reddit.frontpage'), false);
    assert.equal(isHidden('com.google.android.youtube'), true);
    await shoot(page, 'apps-filter');
    await tap('All 5');

    await tap(/^YouTube 20/);
    await title('App');
    await page.getByText('With NoMount. Other apps cannot see a mount').waitFor();
    await page.getByText('278 MB: 142 MB patched, 136 MB original').waitFor();
    await page.getByText('Redirected with NoMount').waitFor();
    await shoot(page, 'app');
    await page.getByText('Morphe log').scrollIntoViewIfNeeded();
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await shoot(page, 'app-details');

    await tap('Copy the package name');
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), 'com.google.android.youtube');
    await tap('Stop');
    await page.getByText('Stopped').waitFor();
    assert.match(read('calls'), /am force-stop com\.google\.android\.youtube/);
    await tap('Open');
    await tap('App info');
    await tap('Morphe');
    await tap(/^Clear cache/);
    await page.getByText('Cache cleared').waitFor();
    assert.match(read('calls'), /APPLICATION_DETAILS_SETTINGS -d package:com\.google\.android\.youtube/);
    assert.match(read('calls'), /am start --user current -n app\.morphe\.manager/);
    assert.match(read('calls'), /pm clear --cache-only com\.google\.android\.youtube/);

    await toggle(/^Hide in the module list/);
    assert.equal(isHidden('com.google.android.youtube'), false);
    await toggle(/^Hide in the module list/);
    assert.equal(isHidden('com.google.android.youtube'), true);

    await tap(/^Use the original app/);
    await dialog.getByRole('heading', { name: 'Use the original app?' }).waitFor();
    await shoot(page, 'original-app-dialog');
    await dialog.getByRole('button', { name: 'Use' }).click();
    await page.getByText('YouTube is the original app until the next boot').waitFor();
    assert.doesNotMatch(read('rules'), /youtube-morphe/);
    await page.evaluate(() => window.scrollTo(0, 0));
    await shoot(page, 'app-original');
    await tap(/^Patch again/);
    await page.getByText('YouTube is patched').waitFor();
    assert.match(read('rules'), /youtube-morphe/);
    await tap('Back');
    await title('Apps');

    await toggle(/^Hiding modules/);
    await page.getByText('Not hiding modules').waitFor();
    assert.equal(isHidden('com.google.android.youtube'), false);
    await shoot(page, 'hide-off');
    await tap('Home');
    await page.getByText('0 of 5 modules hidden').waitFor();
    await tap(/^Spotify/);
    await title('App');
    await page.getByText('9.1.2', { exact: true }).waitFor();
    await shoot(page, 'app-problem');
    await tap('Back');
    await shoot(page, 'home-off');
    await tap('Apps');
    await toggle(/^Not hiding modules/);
    assert.equal(isHidden('com.google.android.youtube'), true);
    assert.equal(isHidden('com.reddit.frontpage'), false, 'the choice for one app is kept');

    await tap('Settings');
    await page.getByRole('radio', { name: 'Newest' }).click();
    await toggle(/^Package names/);
    await page.getByText('App list').scrollIntoViewIfNeeded();
    await tap('Apps');
    await page.getByText('com.twitter.android').waitFor();
    assert.deepEqual(await names(), ['Reddit', 'YouTube', 'YouTube Music', 'X', 'Spotify']);
    await shoot(page, 'apps-newest-packages');
    await tap('Settings');
    await page.getByRole('radio', { name: 'Size' }).click();
    await tap('Apps');
    assert.deepEqual(await names(), ['YouTube', 'X', 'Reddit', 'Spotify', 'YouTube Music']);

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

    for (const id of fs.readdirSync(path.join(root, 'data/adb/modules')).filter((name) => name.endsWith('-morphe'))) {
      const folder = path.join(root, `data/adb/modules/${id}`);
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

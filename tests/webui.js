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

/** Runs one part of the test in its own fake Android. */
async function test(browser, prefix, part) {
  const { backend, root } = await startBackend();
  const read = (file) => fs.readFileSync(path.join(root, file), 'utf8').trim();
  const isHidden = (id) => !fs.existsSync(path.join(root, `data/adb/modules/${id}-morphe/module.prop`));

  let shots = 0;
  const shoot = async (page, name) => {
    await page.waitForTimeout(150);
    await page.evaluate(() => {
      const endless = (animation) => animation.effect.getComputedTiming().endTime === Infinity;
      const running = document.getAnimations().filter((animation) => !endless(animation));
      return Promise.allSettled(running.map(({ finished }) => finished));
    });

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    assert.equal(overflow, 0, `${name} scrolls sideways`);

    const cut = await page.evaluate(
      () => [...document.querySelectorAll('.group')].filter((group) => group.scrollWidth > group.clientWidth).length,
    );
    assert.equal(cut, 0, `${name} has a cut item`);

    const text = await page.locator('body').innerText();
    assert.doesNotMatch(text, /null|undefined|NaN/, `${name} shows a missing value`);

    shots++;
    const file = `${prefix}${String(shots).padStart(2, '0')}-${name}.png`;
    await page.screenshot({ path: path.join(output, file) });
    console.log(`ok      ${file}`);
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

    const names = () => page.locator('.split-item .item-title').allInnerTexts();

    await part({
      browser,
      page,
      root,
      read,
      isHidden,
      shoot,
      tap,
      toggle,
      title,
      dialog,
      dialogClosed,
      reboot,
      cssVariable,
      names,
    });
  } finally {
    backend.removeAllListeners('exit');
    backend.stdin.end();
  }
}

async function testApps({
  page,
  root,
  read,
  isHidden,
  shoot,
  tap,
  toggle,
  title,
  dialog,
  dialogClosed,
  cssVariable,
  names,
}) {
  await cssVariable('--primary', '#81d3dd');
  await page.getByText('5 of 5 modules hidden').waitFor();
  await page.getByText('4 of 5 apps').waitFor();
  await page.getByText('3 of 5 apps').waitFor();
  await page.getByText('Active, driver 23').waitFor();
  await page.getByText('v9.1.2 is installed but the patch is for v9.0.8').waitFor();
  await shoot(page, 'home');

  await tap(/^Diagnostics/);
  await title('Diagnostics');
  await page.getByText('4 issues').waitFor();
  await page.getByText('Conflicts with YouTube RV').waitFor();
  await shoot(page, 'diagnostics');
  await tap('Remove');
  await page.getByText('3 issues').waitFor();
  assert.doesNotMatch(read('rules'), /com\.old\.app/);
  await page.getByText('Open X, then check again').waitFor();
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await shoot(page, 'diagnostics-passed');
  await tap('Check again');
  await page.getByText('Check complete').waitFor();
  await tap('Optimize all');
  await dialog.getByRole('heading', { name: 'Optimize 2 apps?' }).waitFor();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await dialogClosed();
  await tap('Back');
  await title('Morphe Hider');

  await tap(/^Storage/);
  await title('Storage');
  await page.getByText('488 MB', { exact: true }).waitFor();
  await shoot(page, 'storage');
  await tap(/^YouTube 562/);
  await title('App details');
  await tap('Back');
  await title('Storage');
  await tap('Back');
  await title('Morphe Hider');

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
  await page.getByText('No matching apps').waitFor();
  await page.getByRole('searchbox').fill('');
  await tap('Unpatched 1');
  assert.deepEqual(await names(), ['Spotify']);
  await tap(/^Spotify/);
  await title('App details');
  await page.goBack();
  await title('Apps');
  assert.deepEqual(await names(), ['Spotify'], 'the filter is kept');
  await tap('Unoptimized 2');
  assert.deepEqual(await names(), ['Spotify', 'X']);
  await shoot(page, 'apps-unoptimized');
  await tap('All 5');

  await toggle('Hide Reddit');
  await tap('Visible 1');
  assert.deepEqual(await names(), ['Reddit']);
  assert.equal(isHidden('com.reddit.frontpage'), false);
  assert.equal(isHidden('com.google.android.youtube'), true);
  await shoot(page, 'apps-filter');
  await tap('All 5');

  await tap(/^YouTube 20/);
  await title('App details');
  await page.getByText('NoMount, hidden from other apps').waitFor();
  await page.getByText('136 MB', { exact: true }).waitFor();
  await page.getByText('Redirected with NoMount').waitFor();
  await page.getByText('Fully compiled on install').waitFor();
  await page.getByText('284 MB', { exact: true }).waitFor();
  await shoot(page, 'app');
  await page.getByText('Copy log').scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await shoot(page, 'app-details');

  await tap('Copy package name');
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), 'com.google.android.youtube');
  await tap('Stop');
  await page.getByText('App stopped').waitFor();
  assert.match(read('calls'), /am force-stop com\.google\.android\.youtube/);
  await tap('Open');
  await tap('Info');
  await tap('Morphe');
  await tap(/^Clear cache/);
  await page.getByText('Cache cleared').waitFor();
  assert.match(read('calls'), /APPLICATION_DETAILS_SETTINGS -d package:com\.google\.android\.youtube/);
  assert.match(read('calls'), /am start --user current -n app\.morphe\.manager/);
  assert.match(read('calls'), /pm clear --cache-only com\.google\.android\.youtube/);

  await toggle(/^Hide module/);
  assert.equal(isHidden('com.google.android.youtube'), false);
  await toggle(/^Hide module/);
  assert.equal(isHidden('com.google.android.youtube'), true);

  await tap(/^Pause patch/);
  await dialog.getByRole('heading', { name: 'Pause patch?' }).waitFor();
  await shoot(page, 'pause-dialog');
  await dialog.getByRole('button', { name: 'Pause' }).click();
  await page.getByText('Patch paused until the next reboot').waitFor();
  assert.doesNotMatch(read('rules'), /youtube-morphe/);
  await page.evaluate(() => window.scrollTo(0, 0));
  await shoot(page, 'app-paused');
  await tap(/^Resume patch/);
  await page.getByText('Patch active').waitFor();
  assert.match(read('rules'), /youtube-morphe/);
  await tap('Back');
  await title('Apps');

  await tap(/^X 11/);
  await title('App details');
  await page.getByText('Not compiled, the app can be slow').waitFor();
  await shoot(page, 'app-unoptimized');
  fs.writeFileSync(path.join(root, 'slow'), '');
  await tap(/^Optimize/);
  await page.getByText('You can leave this screen').waitFor();
  await shoot(page, 'app-optimizing');
  await tap('Back');
  await page.getByText('Optimizing', { exact: true }).waitFor();
  await shoot(page, 'apps-optimizing');
  fs.unlinkSync(path.join(root, 'slow'));
  await page.getByText('Optimizing', { exact: true }).waitFor({ state: 'detached' });
  await tap(/^X 11/);
  await page.getByText('Fully compiled on request').waitFor();
  await shoot(page, 'app-optimized');
  await tap('Back');
  await title('Apps');

  await tap('Optimize all');
  await dialog.getByRole('heading', { name: 'Optimize 1 app?' }).waitFor();
  await shoot(page, 'optimize-all-dialog');
  await dialog.getByRole('button', { name: 'Optimize' }).click();
  await page.getByRole('button', { name: /^Unoptimized/ }).waitFor({ state: 'detached' });
  await tap('Optimize all');
  await page.getByText('No unoptimized apps').waitFor();

  await toggle(/^Hide modules/);
  await page.getByText('0 of 5 hidden').waitFor();
  assert.equal(isHidden('com.google.android.youtube'), false);
  await shoot(page, 'hide-off');
  await tap('Home');
  await page.getByText('0 of 5 modules hidden').waitFor();
  await tap(/^Spotify/);
  await title('App details');
  await page.getByText('9.1.2', { exact: true }).waitFor();
  await shoot(page, 'app-problem');
  await tap('Back');
  await shoot(page, 'home-off');
  await tap('Apps');
  await toggle(/^Hide modules/);
  assert.equal(isHidden('com.google.android.youtube'), true);
  assert.equal(isHidden('com.reddit.frontpage'), false, 'the choice for one app is kept');
}

async function testSettings({
  browser,
  page,
  root,
  read,
  isHidden,
  shoot,
  tap,
  toggle,
  title,
  dialog,
  dialogClosed,
  reboot,
  cssVariable,
  names,
}) {
  await tap('Apps');
  await toggle('Hide Reddit');

  await tap('Settings');
  await page.getByRole('radio', { name: 'Date' }).click();
  await toggle(/^Show package names/);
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
  await tap('Issues');
  await page.getByText('No issues').waitFor();
  await tap('Issues');
  await page.getByRole('radio', { name: 'Previous boot' }).click();
  await page.getByText('08:02:10').waitFor();
  await shoot(page, 'log-previous-boot');
  await tap('Copy');
  await page.getByText('Copied').waitFor();
  assert.match(await page.evaluate(() => navigator.clipboard.readText()), /12-28 08:02:10 I\/boot/);

  await tap('Settings');
  await title('Settings');
  await shoot(page, 'settings');
  await toggle(/^Auto-hide/);
  assert.equal(read('data/adb/morphe_hider/config/watch'), '0');
  await toggle(/^Auto-hide/);
  assert.equal(read('data/adb/morphe_hider/config/watch'), '1');
  await toggle(/^Auto-optimize/);
  assert.equal(read('data/adb/morphe_hider/config/optimize'), '1');
  await page.getByText('App list').evaluate((node) => window.scrollTo(0, node.offsetTop - 80));
  await shoot(page, 'settings-optimize');

  await page.getByRole('radio', { name: 'Light' }).click();
  await cssVariable('--primary', '#006971');
  await shoot(page, 'theme-light');
  await page.getByRole('radio', { name: 'Purple' }).click();
  await cssVariable('--primary', '#6c538b');
  await page.getByRole('radio', { name: 'Dark' }).click();
  await toggle(/Pure black/);
  await cssVariable('--surface', '#000000');
  await shoot(page, 'theme-black');
  await page.reload();
  await title('Morphe Hider');
  await cssVariable('--surface', '#000000');
  await tap('Settings');
  await toggle(/Pure black/);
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

  await tap(/Reset settings/);
  await shoot(page, 'reset-dialog');
  await dialog.getByRole('button', { name: 'Reset' }).click();
  await page.getByText('Settings reset').waitFor();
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
  await light.getByText('Auto-hide stopped').waitFor();
  await shoot(light, 'light-watcher-stopped-360px');

  for (const id of fs.readdirSync(path.join(root, 'data/adb/modules')).filter((name) => name.endsWith('-morphe'))) {
    const folder = path.join(root, `data/adb/modules/${id}`);
    fs.renameSync(folder, path.join(root, `removed-${id}`));
  }
  fs.writeFileSync(path.join(root, 'data/adb/morphe_hider/config/watch'), '0\n');
  const empty = await openPage(browser, root);
  await empty.getByText('No patched apps').waitFor();
  await empty.getByRole('button', { name: 'Apps' }).click();
  await empty.getByText(/Patch an app with root mount/).waitFor();
  await shoot(empty, 'no-apps');
}

async function main() {
  fs.mkdirSync(output, { recursive: true });
  const browser = await chromium.launch();

  try {
    await Promise.all([test(browser, 'a', testApps), test(browser, 'b', testSettings)]);
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

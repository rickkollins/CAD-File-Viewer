// Smoke test: launches the real Electron app with each sample file as a
// command-line argument (exactly what the right-click menu does) and checks
// the model statistics shown in the info panel.
const { _electron: electron } = require('playwright');
const path = require('path');
const assert = require('assert');

const root = path.join(__dirname, '..');
const samples = ['box-ascii.stl', 'box-binary.stl', 'box.3mf', 'box.obj'];

(async () => {
  let failed = 0;
  for (const name of samples) {
    const app = await electron.launch({
      args: [root, path.join(root, 'samples', name), '--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
      cwd: root,
    });
    try {
      const win = await app.firstWindow();
      await win.waitForSelector('#info:not(.hidden)', { timeout: 15000 });
      const text = (id) => win.textContent(`#info-${id}`);
      assert.strictEqual(await text('name'), name);
      assert.strictEqual(await text('tris'), '12');
      assert.strictEqual(await text('area'), '2,200.0 mm²');
      assert.strictEqual(await text('volume'), '6.00 cm³');
      assert.match(await win.title(), new RegExp(name.replace('.', '\\.')));
      console.log(`ok   ${name}`);
    } catch (err) {
      failed++;
      console.error(`FAIL ${name}: ${err.message}`);
    } finally {
      await app.close();
    }
  }
  process.exit(failed ? 1 : 0);
})();

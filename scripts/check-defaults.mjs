// Check the opening view of a nested model live and in a portable file.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { open, until } from "./drive-page.mjs";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "A long model name for a narrow Browser "));
const cli = fileURLToPath(new URL("../bin/plynth", import.meta.url));
const file = path.join(dir, "portable.html");
let page;
try {
  fs.cpSync(new URL("../example/out", import.meta.url), dir, { recursive: true });
  execFileSync(process.execPath, [cli, "share", dir, "--out", file]);
  page = await open(dir, { size: [940, 800] });
  for (const portable of [false, true]) {
    if (portable) {
      const url = pathToFileURL(file).href;
      await page.send("Page.navigate", { url });
      await until("portable model", () => page.ev('!!window.PLYNTH_SHARE && !!document.getElementById("loading")?.hidden').catch(() => false));
    }
    assert(await page.ev(`(() => {
      const title = document.querySelector("#items h2"), name = document.getElementById("ver");
      return title.getBoundingClientRect().left + title.scrollWidth <= name.getBoundingClientRect().left
        && name.getBoundingClientRect().right <= document.getElementById("items").getBoundingClientRect().right;
    })()`));
    const expanded = () => page.ev('document.querySelectorAll("#tree button.car[aria-expanded=true]").length');
    assert.equal(await expanded(), 0);
    await page.ev('document.getElementById("b-expand-all").click()');
    assert(await expanded() > 0);
    await page.ev('document.getElementById("t-explode").click()');
    assert.equal(await page.ev('document.getElementById("x-lvv").textContent'), "1");
    await page.ev(`(() => { const slider = document.getElementById("x-lv");
      slider.value = slider.max;
      slider.dispatchEvent(new Event("input"));
    })()`);
    assert.equal(await page.ev('document.getElementById("x-lvv").textContent'), "All");
    assert.deepEqual(page.log, []);
  }
  console.log("check-defaults: ok");
} finally {
  page?.stop();
  fs.rmSync(dir, { recursive: true, force: true });
}

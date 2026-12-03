#!/usr/bin/env node
// Check that a moving part can be found and moved by hand, before each release, by driving the page in a headless
// browser on a made-up model: an arm that turns (the motion Swing), a slider that slides (Push), a post that stays,
// and three parts whose joints carry labels: a dial that turns and presses, a lid and a carriage.
//
//     node scripts/check-motion-bar.mjs [DIR]    # DIR keeps the made-up model there, and a picture of each step
//
// It fails, naming the check, when:
//   1. the motion bar has no pause after its menu while Play runs; pausing puts the parts back or leaves them moving,
//      or its sliders not live where the run stopped; play does not go on from the pause, or, once a slider has
//      moved the parts, does not start again; or the run's end does not put the parts back;
//   2. the details of a part a motion moves have no button for the motion, a still part has one, the button does not
//      open the bar on that motion, stopped; or, with the bar open, picking a moving part in the Browser or the model
//      does not switch the bar's menu to its motion;
//   3. a moving part under the pointer shows no grab hand and no "Drag to turn" or "Drag to slide" under its name; a
//      dial whose joints are labelled Turn and Press does not say "Drag to turn or press"; labels that are not one
//      word ("Left hinge", "Slide 2") do not give way to the joints' kinds; two joints labelled Move say it twice, or
//      a joint that cannot move is named; a still part shows a hint; one shows in Measure, with Isolate waiting for a
//      pick or exploded, where a drag would not pose it, or not with Section on, where it would; or dragging the part
//      shows no grabbing hand;
//   4. the details' × does not keep them closed for the next pick and after a reload, keeping the pick; the details
//      button under the view cube does not bring them back, or is not pressed while they are on; Esc does not let go
//      of the pick; or Measure's readout does not show with the details off;
//   5. the page logs an error or a warning.
// Plain Node 22 or later, no dependencies, and Chrome, Chromium, Edge or Brave.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { open, sleep, box, glb } from "./drive-page.mjs";

const fails = [];
const check = (ok, what) => { if (!ok) fails.push(what); return ok; };

function model(dir) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "assembly.glb"), glb([
    { name: "arm", box: box([2, 20], [-2, 2], [0, 4]) },
    { name: "slider", box: box([-20, -10], [-3, 3], [0, 4]) },
    { name: "post", box: box([24, 30], [10, 16], [0, 10]) },          // clear of the arm's swing
    { name: "dial", box: box([-20, -14], [-16, -10], [0, 6]) },
    { name: "lid", box: box([-20, -12], [8, 14], [0, 2]) },
    { name: "carriage", box: box([24, 30], [-16, -10], [0, 4]) },
  ]));
  fs.writeFileSync(path.join(dir, "viewer.json"), JSON.stringify({ title: "Motion bar check", motions: [
    { label: "Swing", nodes: ["arm"], joints: [{ turn: [0, 0, 1], at: [0, 0, 0], min: -90, max: 90 }], frames: [[0, 0], [1000, 90], [2000, 0]] },
    { label: "Push", nodes: ["slider"], joints: [{ slide: [1, 0, 0], min: 0, max: 8 }], frames: [[0, 0], [600, 8], [1200, 0]] },
    // posed by hand only, no frames, so Play runs Swing and Push as before
    { label: "Volume", nodes: ["dial"], joints: [{ turn: [0, 0, 1], at: [-17, -13, 0], min: -150, max: 150, label: "Turn" }, { slide: [0, 0, 1], min: -0.5, max: 0, label: "Press" }] },
    { label: "Lid", nodes: ["lid"], joints: [{ turn: [1, 0, 0], at: [0, 8, 2], min: -90, max: 0, label: "Left hinge" }, { slide: [1, 0, 0], min: 0, max: 4, label: "Slide 2" }] },
    { label: "Carriage", nodes: ["carriage"], joints: [{ slide: [1, 0, 0], min: 0, max: 6, label: "Move" }, { slide: [0, 1, 0], min: -4, max: 0, label: "move" },
      { turn: [0, 0, 1], at: [27, -13, 0], min: 0, max: 0, label: "Spin" }] },                       // Spin cannot move
  ] }));
}

// in the page: the motion bar, the details and the Browser's pick, read as a person reads them
const BAR = `(() => { const $ = (id) => document.getElementById(id), run = $("j-run"), s = $("j-0");
  return { open: !$("jointbar").hidden, motion: $("j-pick").value, run: run ? run.getAttribute("aria-label") : null, runTitle: run ? run.title : "",
    value: s ? +s.value : null, live: !!s && !s.disabled }; })()`;
const DETAILS = `(() => { const $ = (id) => document.getElementById(id), b = $("b-info"), moves = $("r-moves");
  return { shown: !$("readout").hidden, name: $("rhint").textContent, button: b ? b.getAttribute("aria-pressed") : null,
    moves: moves && !moves.hidden ? [...moves.querySelectorAll("button")].map((x) => x.textContent) : [],
    picked: __t.rows().filter((r) => r.picked).map((r) => r.name) }; })()`;

const keep = process.argv[2] ? path.resolve(process.argv[2]) : null;
const tmp = keep || fs.mkdtempSync(path.join(os.tmpdir(), "plynth-motion-bar-"));
let p = null;
try {
  model(tmp);
  p = await open(tmp);
  const { ev } = p, bar = () => ev(BAR), det = () => ev(DETAILS);
  const click = (id) => ev(`document.getElementById(${JSON.stringify(id)}).click()`);
  const shot = (name) => keep && p.shot(path.join(tmp, name + ".png"));
  const hint = async ([x, y]) => { await p.hover(x, y); return { name: await ev("__t.tagName()"), hint: await ev("__t.tagHint()"), cursor: await ev("__t.cursor()") }; };
  // the first point, on a grid over the view, where the hover tag names each part: one pass for them all
  const findEach = async (names, step = 30) => {
    const [w, h] = await ev(`[innerWidth, innerHeight]`), got = {};
    for (let y = step; y < h - step; y += step) for (let x = step; x < w - step; x += step) {
      await p.hover(x, y);
      const n = await ev("__t.tagName()");
      if (names.includes(n) && !got[n]) got[n] = [x, y];
      if (names.every((k) => got[k])) return got;
    }
    return got;
  };

  // 1. pause and play, in the bar after its menu
  await click("t-play"); await sleep(500);
  let b = await bar();
  check(b.open && b.run === "Pause", `1: the motion bar has no pause while Play runs (${JSON.stringify(b)})`);
  if (b.run === "Pause") {
    await click("j-run");
    const b1 = await bar(); await sleep(400); const b2 = await bar();
    check(b1.run === "Play", `1: after pausing, the button does not offer play (${b1.run})`);
    check(b1.motion === "0" && b1.value > 5 && b1.value < 85, `1: pausing half way through Swing puts the arm back, or the slider does not show where it stopped (${b1.value})`);
    check(b2.value === b1.value, `1: after pausing, the arm still moves (${b1.value}, then ${b2.value})`);
    check(b1.live, "1: after pausing, Swing's slider is not live");
    await shot("1-paused");
    await click("j-run"); await sleep(200);
    const b3 = await bar();
    check(b3.run === "Pause" && b3.value > b1.value + 1, `1: play after the pause does not go on from where it stopped (${b1.value}, then ${b3.value})`);
    await click("j-run");
    await ev(`(() => { const s = document.getElementById("j-0"); s.value = 10; s.dispatchEvent(new Event("input")); })()`);
    const b4 = await bar();
    check(/start/.test(b4.runTitle), `1: with the arm moved by hand, play does not say it starts again (${b4.runTitle})`);
    await click("j-run"); await sleep(150);
    const b5 = await bar();
    check(b5.run === "Pause" && b5.value < 30, `1: play after moving a slider does not start the run again (${b5.value})`);
    await sleep(3900);
    const b6 = await bar();
    check(b6.run === "Play" && b6.value === 0, `1: the run's end does not put the parts back (${JSON.stringify(b6)})`);
  }
  await click("t-play");                                                // the bar closed, the parts back

  // 2. the motion in a moving part's details
  await ev(`__t.pick("Arm")`);
  let d = await det();
  check(d.shown && d.moves.length === 1 && d.moves[0] === "Swing", `2: the arm's details offer no Swing button (${JSON.stringify(d)})`);
  await shot("2-details");
  await ev(`__t.pick("Post")`);
  d = await det();
  check(d.shown && !d.moves.length, `2: the post, which no motion moves, has a motion button (${d.moves})`);
  await ev(`__t.pick("Arm")`);
  if ((await det()).moves.length) {
    await ev(`document.querySelector("#r-moves button").click()`);
    b = await bar();
    check(b.open && b.motion === "0" && b.run === "Play" && b.live, `2: Swing's button does not open the bar on Swing, stopped and live (${JSON.stringify(b)})`);
    await shot("2-swing-opened");
  } else await click("t-play");
  await ev(`__t.pick("Slider")`);
  b = await bar();
  check(b.open && b.motion === "1", `2: with the bar open, picking the slider in the Browser does not switch the menu to Push (${b.motion})`);
  const at = await findEach(["Arm", "Slider", "Post", "Dial", "Lid", "Carriage"]);
  const { Arm: armAt, Slider: sliderAt, Post: postAt } = at;
  check(Object.keys(at).length === 6, `could not find every part under the pointer (${JSON.stringify(at)})`);
  if (armAt) {
    await p.clickAt(...armAt);
    b = await bar();
    check(b.motion === "0", `2: with the bar open, clicking the arm in the model does not switch the menu to Swing (${b.motion})`);
    d = await det();
    check(d.picked.includes("Arm"), `2: clicking the arm with the bar open does not pick it (${d.picked})`);
  }
  await click("t-play");
  if ((await det()).picked.length) await ev(`__t.pick(${JSON.stringify((await det()).picked[0])})`);

  // 3. the hint over a part a drag would move
  if (armAt && sliderAt && postAt) {
    let h = await hint(armAt);
    check(h.hint === "Drag to turn" && h.cursor === "grab", `3: over the arm, no "Drag to turn" and grab hand (${JSON.stringify(h)})`);
    await shot("3-hint");
    h = await hint(sliderAt);
    check(h.hint === "Drag to slide" && h.cursor === "grab", `3: over the slider, no "Drag to slide" and grab hand (${JSON.stringify(h)})`);
    h = await hint(postAt);
    check(!h.hint && h.cursor !== "grab", `3: over the post, which does not move, a hint or a grab hand (${JSON.stringify(h)})`);
    // the joints' own words: a label of one word is the verb, anything else gives way to the kind, and each word comes once
    for (const [name, words, why] of [["Dial", "Drag to turn or press", "whose joints are labelled Turn and Press"],
      ["Lid", "Drag to turn or slide", 'whose labels "Left hinge" and "Slide 2" are not one word'],
      ["Carriage", "Drag to move", "whose two slides are labelled Move and whose Spin cannot move"]]) {
      if (!at[name]) continue;
      h = await hint(at[name]);
      check(h.hint === words && h.cursor === "grab", `3: over the ${name.toLowerCase()}, ${why}, no "${words}" and grab hand (${JSON.stringify(h)})`);
      if (name === "Dial") await shot("3-hint-dial");
    }
    await click("t-measure");
    h = await hint(armAt);
    check(!h.hint && h.cursor !== "grab", `3: in Measure, a hint or grab hand over the arm, where a drag measures (${JSON.stringify(h)})`);
    await click("t-measure");
    await click("t-isolate");
    h = await hint(armAt);
    check(!h.hint && h.cursor !== "grab", `3: with Isolate waiting for a pick, a hint or grab hand over the arm (${JSON.stringify(h)})`);
    await p.key("Escape", "Escape", 27);
    await click("t-section"); await sleep(300);
    const seen = [];                              // over the arm, off Section's arrow, whose drag moves the plane instead
    for (const at of await p.find("Arm", { step: 30, all: true })) seen.push(await hint(at));
    check(seen.some((x) => x.hint === "Drag to turn" && x.cursor === "grab"), `3: with Section on, where a drag still turns the arm, no hint over it (${JSON.stringify(seen.slice(0, 3))})`);
    await click("t-section");
    await click("t-explode"); await sleep(900);
    const apart = await p.find("Arm", { step: 30 });
    h = apart ? await hint(apart) : null;
    check(h && !h.hint && h.cursor !== "grab", `3: exploded, a hint or grab hand over the arm (${JSON.stringify(h)})`);
    await click("t-explode"); await sleep(900);
    // a drag: the grabbing hand while it lasts, then the bar on Swing with the arm turned
    const [x, y] = armAt;
    await p.mouse("mouseMoved", x, y); await p.mouse("mousePressed", x, y, 1);
    for (let i = 1; i <= 8; i++) await p.mouse("mouseMoved", x + i * 4, y + i * 6, 1);
    const during = await ev("__t.cursor()");
    await p.mouse("mouseReleased", x + 32, y + 48);
    b = await bar();
    check(during === "grabbing", `3: dragging the arm shows no grabbing hand (${during})`);
    check(b.open && b.motion === "0" && b.value !== 0, `3: dragging the arm does not turn it in the bar's Swing (${JSON.stringify(b)})`);
    await click("t-play");
  }

  // 4. the details closed stay closed, until the button brings them back
  await ev(`__t.pick("Arm")`);
  d = await det();
  check(d.shown && d.button === "true", `4: picked, the details do not show, or their button is not pressed (${JSON.stringify(d)})`);
  await ev(`document.querySelector("#readout button.x").click()`);
  d = await det();
  check(!d.shown && d.picked.includes("Arm") && d.button === "false", `4: the × does not close the details and keep the pick, with the button up (${JSON.stringify(d)})`);
  await ev(`__t.pick("Post")`);
  d = await det();
  check(!d.shown && d.picked.includes("Post"), `4: the details closed open again on the next pick (${JSON.stringify(d)})`);
  await shot("4-closed-after-pick");
  await p.load();
  await ev(`__t.pick("Arm")`);
  d = await det();
  check(!d.shown && d.button === "false", `4: the details closed open again after a reload (${JSON.stringify(d)})`);
  await click("t-measure");
  check(await ev(`!document.getElementById("readout").hidden`), "4: with the details off, Measure's readout does not show");
  await click("t-measure");
  if (await ev(`!!document.getElementById("b-info")`)) {
    await click("b-info");
    d = await det();
    check(d.shown && d.name === "Arm" && d.button === "true", `4: the details button does not bring back the arm's details, pressed (${JSON.stringify(d)})`);
    await shot("4-button-on");
  } else check(false, "4: no details button under the view cube");
  await p.key("Escape", "Escape", 27);
  d = await det();
  check(!d.picked.length && !d.shown, `4: Esc does not let go of the pick (${JSON.stringify(d)})`);
  await ev(`__t.pick("Post")`);
  d = await det();
  check(d.shown, "4: after Esc, the next pick's details do not show");

  // 5. the console
  check(!p.log.length, `5: the page logged:\n${p.log.map((l) => "      " + l).join("\n")}`);
} catch (e) {
  fails.push(`could not run: ${e.message.split("\n")[0]}`);
} finally {
  if (p) p.stop();
  if (!keep) setTimeout(() => fs.rmSync(tmp, { recursive: true, force: true }), 600);
}
if (fails.length) { console.error("check-motion-bar failed:\n" + fails.map((f) => "  " + f).join("\n")); process.exitCode = 1; }
else console.log("check-motion-bar: ok" + (keep ? `; the model and a picture of each step are in ${tmp}` : ""));

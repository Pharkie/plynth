#!/usr/bin/env node
// Check the page against docs/design-system.md, before each release:
//
//     node scripts/check-design.mjs [viewer/index.html]
//
// It fails, naming the line, on:
//   1. a colour literal in the CSS outside :root's token blocks, or in a style="" attribute in the markup,
//      unless EXCEPTIONS below allows it;
//   2. a font size under MIN_FONT_PX, after resolving var(--token);
//   3. a panel (an element with the class "panel" that is not a button) with no close control: a button.x,
//      or the Browser's button.fold, unless the element says why in data-no-close="...";
//   4. the two dark-theme token blocks differing, since the page must repeat them (one for the system's
//      setting, one for the Display menu's choice) and a change to one alone is a bug in one theme.
// Plain Node, no dependencies.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const MIN_FONT_PX = 11;          // docs/design-system.md, Type: the smallest text on the page

// A colour literal allowed outside the tokens: [selector, property, why]. Keep it short; each needs a reason.
// None today: every colour on the page comes from a token.
const EXCEPTIONS = [
  // ["#example", "color", "why this one colour cannot be a token"],
];

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const file = process.argv[2] || path.join(root, "viewer", "index.html");
const src = fs.readFileSync(file, "utf8");
const fails = [];
const lineAt = (i) => src.slice(0, i).split("\n").length;
const fail = (i, msg) => fails.push(`${path.relative(process.cwd(), file)}:${lineAt(i)}: ${msg}`);

// ---------- the CSS: each declaration with its selector, its place in the file, and whether it is in a :root block ----------
const COLOUR = /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(|\b(?:white|black|red|green|blue|yellow|orange|purple|pink|grey|gray|silver|navy|teal|maroon|olive|lime|aqua|fuchsia|gold|violet|indigo|crimson|tomato|coral)\b/i;
const decls = [];                 // { sel, prop, value, at, root }
const rootBlocks = [];            // { sel, at, body }
const styleRe = /<style[^>]*>([\s\S]*?)<\/style>/gi;
for (let m; (m = styleRe.exec(src)); ) {
  const base = m.index + m[0].indexOf(">") + 1;
  // blank the comments, keeping every offset, so a comment can mention a colour
  const css = m[1].replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, " "));
  const stack = [];
  let start = 0;
  for (let i = 0; i < css.length; i++) {
    const ch = css[i];
    if (ch === "{") { stack.push({ sel: css.slice(start, i).trim(), open: i }); start = i + 1; }
    else if (ch === "}") {
      const blk = stack.pop();
      if (blk && !blk.sel.startsWith("@")) {
        const body = css.slice(blk.open + 1, i), isRoot = /^:root\b/.test(blk.sel);
        if (isRoot) rootBlocks.push({ sel: blk.sel, at: base + blk.open, body });
        let off = blk.open + 1;
        for (const part of body.split(";")) {
          const c = part.indexOf(":");
          if (c > 0 && !/^\s*$/.test(part)) {
            const lead = part.length - part.trimStart().length;
            decls.push({ sel: blk.sel, prop: part.slice(0, c).trim(), value: part.slice(c + 1).trim(), at: base + off + lead, root: isRoot });
          }
          off += part.length + 1;
        }
      }
      start = i + 1;
    }
  }
}
const tokens = new Map();
for (const d of decls) if (d.root && d.prop.startsWith("--") && !tokens.has(d.prop)) tokens.set(d.prop, d.value);   // the light block, first
const resolve = (v, depth = 0) => (depth > 5 ? v : v.replace(/var\((--[\w-]+)(?:,[^)]*)?\)/g, (all, n) => (tokens.has(n) ? resolve(tokens.get(n), depth + 1) : all)));

// ---------- the markup: the page outside its <style> and <script> blocks ----------
const blank = (s, re) => s.replace(re, (b) => b.replace(/[^\n]/g, " "));
const markup = blank(blank(src, /<style[\s\S]*?<\/style>/gi), /<script[\s\S]*?<\/script>/gi);
const inline = [];                // style="" attributes, as declarations
for (const m of markup.matchAll(/\sstyle\s*=\s*"([^"]*)"/gi))
  for (const part of m[1].split(";")) { const c = part.indexOf(":"); if (c > 0) inline.push({ sel: "style=\"\"", prop: part.slice(0, c).trim(), value: part.slice(c + 1).trim(), at: m.index }); }

// ---------- rule 1: colours come from the tokens ----------
for (const d of [...decls, ...inline]) {
  if (d.root) continue;
  const lit = COLOUR.exec(d.value);
  if (!lit) continue;
  if (EXCEPTIONS.some(([s, p]) => s === d.sel && p === d.prop)) continue;
  fail(d.at, `colour literal "${lit[0]}" in ${d.sel} { ${d.prop} }: use a token from :root, or add the exception to EXCEPTIONS with its reason`);
}

// ---------- rule 2: no text under the minimum ----------
const sizeOf = (d) => {
  const v = resolve(d.value);
  if (d.prop === "font-size") return v;
  if (d.prop !== "font") return null;
  // the shorthand: [style] [weight] size[/line-height] family; the size is the first length not after a slash
  const m = /(?:^|\s)(\d*\.?\d+(?:px|em|rem|pt|%)|xx-small|x-small|small|smaller)(?=[\s/])/.exec(v);
  return m ? m[1] : `unparsed: ${v}`;
};
for (const d of [...decls, ...inline]) {
  if (d.root && d.prop.startsWith("--fs")) {      // the type scale itself
    const px = /^(\d*\.?\d+)px$/.exec(d.value);
    if (!px || +px[1] < MIN_FONT_PX) fail(d.at, `${d.prop}: ${d.value} is under the ${MIN_FONT_PX} px minimum, or not in px`);
    continue;
  }
  const s = sizeOf(d);
  if (s == null) continue;
  const px = /^(\d*\.?\d+)px$/.exec(s);
  if (!px) fail(d.at, `${d.sel} { ${d.prop}: ${d.value} }: give sizes in px or a --fs token, so they can be checked (read "${s}")`);
  else if (+px[1] < MIN_FONT_PX) fail(d.at, `${d.sel} { ${d.prop}: ${d.value} } is ${px[1]} px, under the ${MIN_FONT_PX} px minimum`);
}

// ---------- rule 3: every panel can be closed ----------
for (const m of markup.matchAll(/<([a-z][\w-]*)\b([^>]*)>/gi)) {
  const [tag, attrs] = [m[1].toLowerCase(), m[2]];
  const cls = (/\sclass\s*=\s*"([^"]*)"/i.exec(attrs) || [, ""])[1].split(/\s+/);
  if (!cls.includes("panel") || tag === "button") continue;
  const why = /\sdata-no-close\s*=\s*"([^"]*)"/i.exec(attrs);
  if (why) { if (!why[1].trim()) fail(m.index, `<${tag}> has an empty data-no-close: say why it has no ×`); continue; }
  // the element's own content: up to its matching close tag
  const open = new RegExp(`<${tag}\\b`, "gi"), close = new RegExp(`</${tag}\\s*>`, "gi");
  let depth = 1, end = -1, i = m.index + m[0].length;
  while (depth) {
    open.lastIndex = close.lastIndex = i;
    const o = open.exec(markup), c = close.exec(markup);
    if (!c) break;
    if (o && o.index < c.index) { depth++; i = o.index + 1; } else { depth--; i = c.index + c[0].length; end = c.index; }
  }
  const inner = end < 0 ? "" : markup.slice(m.index + m[0].length, end);
  const id = (/\sid\s*=\s*"([^"]*)"/i.exec(attrs) || [, ""])[1];
  if (!/<button\b[^>]*\sclass\s*=\s*"(?:[^"]*\s)?(?:x|fold)(?:\s[^"]*)?"/i.test(inner))
    fail(m.index, `the panel <${tag}${id ? ` id="${id}"` : ""}> has no close control: give it a button.x (or, for the Browser, button.fold), or say why not in data-no-close="..."`);
}

// ---------- rule 4: the two dark blocks agree ----------
const dark = rootBlocks.filter((b) => /dark|:not\(\[data-theme="light"\]\)/.test(b.sel));
const norm = (b) => b.body.split(";").map((x) => x.trim().replace(/\s+/g, " ")).filter(Boolean).sort().join("; ");
if (dark.length !== 2) fails.push(`${path.relative(process.cwd(), file)}: expected two dark-theme :root blocks, found ${dark.length}`);
else if (norm(dark[0]) !== norm(dark[1])) {
  const a = new Set(norm(dark[0]).split("; ")), b = new Set(norm(dark[1]).split("; "));
  const diff = [...[...a].filter((x) => !b.has(x)), ...[...b].filter((x) => !a.has(x))];
  fail(dark[1].at, `the two dark-theme token blocks differ: ${diff.join(" | ")}`);
}

if (fails.length) {
  console.error(fails.join("\n"));
  console.error(`\ncheck-design: ${fails.length} problem${fails.length > 1 ? "s" : ""}. docs/design-system.md says what each rule is for.`);
  process.exit(1);
}
console.log(`check-design: ok (${decls.length + inline.length} declarations, ${tokens.size} tokens)`);

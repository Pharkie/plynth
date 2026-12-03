// The drawing sheets a build lists in viewer.json's "drawings": each a file in the model's folder, an SVG, PNG or JPEG,
// with a title. The page's Drawings panel, plynth drawings and plynth shot --drawing all read the list through here, so
// they number the sheets, name them and refuse the same ones.
export const SHEET_FILE = /\.(svg|png|jpe?g)$/i;
const nice = (f) => f.replace(/^.*\//, "").replace(SHEET_FILE, "").replace(/[_-]+/g, " ").trim().replace(/^./, (c) => c.toUpperCase());

// viewer.json's options to { list: [{ number, file, title }], refused: [why, ...] }, numbered 1 to N as listed. A file must
// be in the folder, or a folder inside it: never absolute, never above it
export function drawingList(o) {
  const list = [], refused = [];
  if (o && o.drawings !== undefined && !Array.isArray(o.drawings)) refused.push('"drawings" is a list: [{"file": "sheet.svg", "title": "..."}]');
  for (const d of o && Array.isArray(o.drawings) ? o.drawings : []) {
    const file = d && typeof d === "object" && typeof d.file === "string" ? d.file.trim() : "";
    const why = !file ? `${JSON.stringify(d)}: a drawing is {"file": "sheet.svg", "title": "..."}`
      : /^([a-z]:|[\\/])/i.test(file) || file.split(/[\\/]/).includes("..") ? `${file}: a drawing must be in the model's folder`
      : !SHEET_FILE.test(file) ? `${file}: a drawing is an SVG, PNG or JPEG` : null;
    if (why) { refused.push(why); continue; }
    const title = typeof d.title === "string" && d.title.trim() ? d.title.trim() : nice(file);
    list.push({ number: list.length + 1, file, title });
  }
  return { list, refused };
}

// a sheet by its number ("2"), its title or its file, with or without the extension, in either case; or null
export function findDrawing(list, want) {
  const w = String(want ?? "").trim().toLowerCase();
  if (!w) return null;
  if (/^\d+$/.test(w)) return list.find((d) => d.number === +w) || null;
  const bare = (f) => f.toLowerCase().replace(/^.*\//, "").replace(SHEET_FILE, "");
  return list.find((d) => d.title.toLowerCase() === w) || list.find((d) => d.file.toLowerCase() === w)
    || list.find((d) => bare(d.file) === w.replace(SHEET_FILE, "")) || null;
}

// the sheets, named for a message: "1 Tab5 (drawing_tab5.svg), 2 ..."
export const drawingNames = (list) => list.map((d) => `${d.number} ${d.title} (${d.file})`).join(", ");

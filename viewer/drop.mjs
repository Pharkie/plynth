// A one-off preview uses the same page in a temporary frame. Keep the current
// model, camera, selection and history untouched until the new model loads.
import { LoadingManager } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

function select(input) {
  const names = input.map(f => f.name);
  if (!names.length) throw new Error("Drop a file from your computer.");
  if (new Set(names).size !== names.length) throw new Error("Drop files with distinct names.");
  if (names.every(n => /\.stl$/i.test(n))) return names;
  const models = names.filter(n => /\.(glb|gltf|obj|3mf|stl)$/i.test(n));
  if (!models.length) throw new Error("Drop GLB, glTF, STL, 3MF or OBJ. For STEP and native CAD conversion, run plynth FILE in the terminal.");
  if (models.length !== 1 || (names.length > 1 && !/\.gl(tf|b)$/i.test(models[0])))
    throw new Error("Drop one model with its glTF resources, or several STL files.");
  return models;
}

// Resolve companion buffers and images only from the drop. Never let an
// imported model resolve a relative URI against the active project's server.
export async function load({ files, input }) {
  const urls = new Map();
  function local(name) {
    const file = input.find(f => f.name === name);
    if (!file) throw new Error("Drop the model with " + name + " or export an embedded GLB.");
    if (!urls.has(name)) urls.set(name, URL.createObjectURL(file));
    return urls.get(name);
  }
  try {
    if (/\.gl(tf|b)$/i.test(files[0])) {
      const manager = new LoadingManager();
      let missing;
      manager.setURLModifier(uri => {
        if (/^(data|blob):/i.test(uri)) return uri;
        try { return local(decodeURIComponent(uri.split(/[?#]/)[0]).replace(/^\.\//, "")); }
        catch (e) { missing = e; throw e; }
      });
      // GLTFLoader checks instanceof ArrayBuffer. Read in this frame even when the File came from the outer page.
      const data = await new Response(input.find(f => f.name === files[0])).arrayBuffer();
      const g = await new GLTFLoader(manager).parseAsync(data, "");
      if (missing) throw missing;
      return g;
    }
    const { loadMeshes } = await import("./mesh-input.mjs");
    return await loadMeshes(files.map(local), files);
  } finally { for (const url of urls.values()) URL.revokeObjectURL(url); }
}

export function listen(drop) {
  for (const event of ["dragover", "drop"]) window.addEventListener(event, e => {
    if (!e.dataTransfer?.types.includes("Files")) return;
    e.preventDefault();
    if (event === "dragover") e.dataTransfer.dropEffect = "copy";
    else drop([...e.dataTransfer.files]);
  });
}

export function previews(dialog, flash) {
  const status = dialog.querySelector("span");
  let active, loading;
  dialog.querySelector("button").onclick = () => dialog.close();
  dialog.onclose = () => {
    loading?.remove();
    active?.remove();
    loading = active = null;
  };
  function fail(message) {
    if (active) active.plynthDrop.notify(message, 6000);
    else { dialog.close(); flash(message, 6000); }
  }
  function drop(input) {
    if (loading) return;
    let files;
    try { files = select(input); }
    catch (e) { fail(e.message); return; }
    const name = files.length === 1 ? files[0] : files.length + " STL files";
    status.textContent = "Opening " + name + "…";
    const frame = loading = document.createElement("iframe");
    frame.title = name;
    frame.style.visibility = "hidden";
    frame.plynthDrop = {
      input, files, name, options: { title: name }, drop,
      done(error) {
        if (frame !== loading) return;
        loading = null;
        if (error) {
          frame.remove();
          status.textContent = active?.title || "";
          fail("Could not open " + name + ". " + error);
          return;
        }
        active?.remove();
        active = frame;
        status.textContent = name;
        frame.style.visibility = "visible";
        frame.focus();
      },
    };
    if (!dialog.open) dialog.showModal();
    frame.src = "./?preview";
    dialog.append(frame);
  }
  listen(drop);
}

// The local server supplies only pictures and a small set of readings.
export function duration(minutes) {
  if (minutes == null) return "—";
  return minutes < 60 ? minutes + " min" : Math.floor(minutes / 60) + "h " + minutes % 60 + "m";
}

export function jobName(name) {
  if (!name) return "No current job";
  const [file, ...parts] = name.split("_"), title = parts.join("_");
  return title && file.replaceAll("-", " ").toLowerCase() === title.toLowerCase() ? title : name;
}

const states = { RUNNING: "Printing", PREPARE: "Preparing", PAUSE: "Paused", FINISH: "Finished",
  FAILED: "Failed", IDLE: "Idle", SLICING: "Slicing", INIT: "Starting" };

export function printerPanel($) {
  const panel = $("printerPanel"), buttons = [$("b-printer"), $("p-monitor")];
  const image = $("pr-image"), camera = $("pr-camera"), status = $("pr-status");
  let session, slotKey;
  function readings(data) {
    const idle = data.state === "IDLE";
    status.textContent = states[data.state] || data.state || "Unknown";
    $("pr-data").hidden = false;
    $("pr-job").hidden = idle;
    $("pr-name").textContent = jobName(data.job);
    $("pr-name").title = data.job || "";
    $("pr-percent").textContent = data.percent == null ? "—" : Math.round(data.percent) + "%";
    const progress = $("pr-progress");
    if (data.percent == null) progress.removeAttribute("value"); else progress.value = data.percent;
    $("pr-layer").textContent = "Layer " + (data.layer ?? "—") + " / " + (data.layers ?? "—");
    $("pr-time").textContent = duration(data.remaining) + " left";
    $("pr-error").hidden = !data.error;
    if (data.error) $("pr-error").textContent = "Printer error " + data.error + " · Check the touchscreen";
    for (const key of ["nozzle", "bed", "chamber"]) {
      const value = data[key], target = data[key + "Target"];
      $("pr-" + key).textContent = value == null ? "—" : Math.round(value) + (target ? "/" + Math.round(target) : "") + " °C";
    }
    const key = JSON.stringify(data.slots);
    if (slotKey === key) return;
    slotKey = key;
    const ams = $("pr-slots");
    ams.replaceChildren();
    if (!data.slots.length) ams.textContent = "No AMS reported";
    for (const slot of data.slots) {
      const cell = document.createElement("div"), spool = document.createElement("span");
      const label = document.createElement("b"), material = document.createElement("span");
      cell.className = "pr-reel";
      cell.classList.toggle("active", slot.active);
      label.textContent = slot.id;
      spool.className = "pr-spool";
      if (slot.colour) spool.style.backgroundColor = slot.colour;
      material.textContent = slot.empty ? "Empty" : slot.material || "Unknown";
      cell.title = [slot.id, material.textContent, slot.colour, slot.active && "Loaded", slot.remaining > 0 && slot.remaining + "% left"].filter(Boolean).join(" · ");
      cell.append(spool, label, material);
      ams.append(cell);
    }
  }

  async function stream(kind, signal) {
    const video = kind === "camera";
    try {
      const response = await fetch("/printer/" + kind, { signal, cache: "no-store", headers: { "X-Plynth-Panel": "printer" } });
      if (!response.ok) throw Error();
      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
      let pending = "";
      while (!signal.aborted) {
        const { value, done } = await reader.read();
        if (done || signal.aborted) break;
        const lines = (pending + value).split("\n");
        pending = lines.pop();
        if (!lines.length) continue;
        const line = lines.at(-1);
        if (video) {
          image.src = "data:image/jpeg;base64," + line;
          image.hidden = false;
          $("pr-video").textContent = "Live";
          camera.disabled = false;
        } else readings(JSON.parse(line));
      }
    } catch { /* A failed feed must not interrupt the other one. */ }
    if (signal.aborted) return;
    if (video) {
      image.hidden = true; image.removeAttribute("src"); camera.disabled = true;
      $("pr-video").textContent = "Camera unavailable";
    } else {
      status.textContent = "Disconnected";
      $("pr-data").hidden = true;
    }
    $("pr-retry").hidden = false;
  }

  function refresh() {
    session?.abort();
    session = null;
    image.hidden = true; image.removeAttribute("src"); camera.disabled = true;
    $("pr-data").hidden = $("pr-retry").hidden = true;
    if (panel.hidden || document.hidden || document.documentElement.classList.contains("presenting")) return;
    status.textContent = "Connecting…";
    $("pr-video").textContent = "Connecting camera…";
    session = new AbortController();
    stream("status", session.signal);
    stream("camera", session.signal);
  }
  function show(on) {
    panel.hidden = !on;
    for (const b of buttons) b.setAttribute("aria-pressed", String(on));
    refresh();
  }
  for (const b of buttons) b.onclick = () => show(panel.hidden);
  $("pr-retry").onclick = refresh;
  camera.onclick = () => {
    if (document.fullscreenElement === camera) document.exitFullscreen();
    else camera.requestFullscreen?.().catch(() => {});
  };
  document.addEventListener("visibilitychange", refresh);
  addEventListener("pagehide", () => session?.abort());
  addEventListener("pageshow", e => { if (e.persisted) refresh(); });
  return { show, refresh };
}

// Silent, constant-rate AVC. One contiguous video chunk with no reordering.
// Assemble the ISO BMFF sample tables after encoding so no server is needed.
const bytes = (...n) => Uint8Array.of(...n);
const zeros = n => new Uint8Array(n);
const u16 = n => bytes(n >>> 8, n);
const u32 = n => bytes(n >>> 24, n >>> 16, n >>> 8, n);
const text = s => new TextEncoder().encode(s);
function box(type, ...parts) {
  const body = new Blob(parts);
  return new Blob([u32(8 + body.size), text(type), body]);
}
const full = (type, ...parts) => box(type, u32(0), ...parts);
function movie(width, height, fps, config, samples, keys) {
  const count = samples.length, size = samples.reduce((n, s) => n + s.length, 0);
  if (!config || !count || !keys.length || size >= 0xffffffff - 8) throw Error("Could not package the movie. Try a shorter capture.");
  const file = box("ftyp", text("isom"), u32(512), text("isomiso2avc1mp41"));
  const matrix = [u32(65536), zeros(12), u32(65536), zeros(12), u32(1 << 30)];
  const duration = [zeros(8), u32(fps), u32(count)];
  const header = full("mvhd", ...duration, u32(65536), u16(256), zeros(10), ...matrix, zeros(24), u32(2));
  const track = box("tkhd", u32(7), zeros(8), u32(1), zeros(4), u32(count), zeros(16), ...matrix, u32(width << 16), u32(height << 16));
  const avc = box("avc1", zeros(6), u16(1), zeros(16), u16(width), u16(height), u32(72 << 16), u32(72 << 16),
    zeros(4), u16(1), zeros(32), u16(24), u16(65535), box("avcC", config));
  const table = box("stbl", full("stsd", u32(1), avc), full("stts", u32(1), u32(count), u32(1)),
    full("stss", u32(keys.length), ...keys.map(u32)), full("stsc", u32(1), u32(1), u32(count), u32(1)),
    full("stsz", u32(0), u32(count), ...samples.map(s => u32(s.length))), full("stco", u32(1), u32(file.size + 8)));
  const media = box("mdia", full("mdhd", ...duration, u16(0x55c4), zeros(2)), full("hdlr", zeros(4), text("vide"), zeros(13)),
    box("minf", box("vmhd", u32(1), zeros(8)), box("dinf", full("dref", u32(1), box("url ", u32(1)))), table));
  return new Blob([file, box("mdat", ...samples), box("moov", header, box("trak", track, media))], { type: "video/mp4" });
}

export async function encodeMovie(canvas, frames, draw, signal) {
  const { width, height } = canvas, fps = 30, large = width > 1920;
  const options = { codec: large ? "avc1.420033" : "avc1.420028", width, height, framerate: fps,
    bitrate: large ? 32000000 : 10000000, latencyMode: "realtime", avc: { format: "avc" } };
  if (!globalThis.VideoEncoder || !(await VideoEncoder.isConfigSupported(options)).supported)
    throw Error("MP4 encoding is unavailable at this size. Try 1080p in Chrome or use plynth shot --mp4.");
  const samples = [], keys = [];
  let config, error;
  const encoder = new VideoEncoder({
    error: e => { error = e; },
    output(chunk, meta) {
      if (meta?.decoderConfig?.description) config = meta.decoderConfig.description;
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data); samples.push(data);
      if (chunk.type === "key") keys.push(samples.length);
    },
  });
  try {
    encoder.configure(options);
    for (let i = 0; i < frames; i++) {
      signal.throwIfAborted();
      if (error) throw error;
      draw(i);
      const frame = new VideoFrame(canvas, { timestamp: Math.round(i * 1e6 / fps) });
      try { encoder.encode(frame, { keyFrame: i % 60 === 0 }); } finally { frame.close(); }
      // Bound the queue even when a software encoder is slower than the renderer.
      if (encoder.encodeQueueSize >= 3) await encoder.flush();
      if (i % 3 === 0) await new Promise(resolve => setTimeout(resolve, 0));
    }
    await encoder.flush();
    signal.throwIfAborted();
    if (samples.length !== frames) throw Error("The encoder dropped frames. Try a smaller size.");
    return movie(width, height, fps, config, samples, keys);
  } finally {
    if (encoder.state !== "closed") encoder.close();
  }
}


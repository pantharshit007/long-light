/** Unpack recordings built into the page, as { name: data URL }. Each buffer appears in the returned object once it is ready.
    One the browser can't read stays missing, and whoever plays it falls back on a synthesised sound. */
export function unpack(ctx, files) {
  const takes = {};
  for (const [name, url] of Object.entries(files)) {
    const bytes = Uint8Array.from(atob(url.slice(url.indexOf(',') + 1)), c => c.charCodeAt(0));
    try { ctx.decodeAudioData(bytes.buffer, b => { takes[name] = b; }, () => {})?.catch?.(() => {}); } catch { /* left out */ }
  }
  return takes;
}

/* The downloadable host is one JavaScript file with the recordings behind it, byte for byte, in a closing comment. The comment
   opens with a line of JSON: the size of each file, and the places where the '/' of a star and slash was blanked so that the
   comment does not end early. The build writes it, the page writes it for a download, and the host reads itself. */
const MARK = '\n/*RECORDINGS ';

/** The parts of the finished file. `files` is { name: bytes }. */
export function pack(script, files) {
  const sizes = Object.entries(files).map(([name, b]) => [name, b.length]), body = new Uint8Array(sizes.reduce((n, s) => n + s[1], 0)), blanked = [];
  let at = 0;
  for (const b of Object.values(files)) { body.set(b, at); at += b.length; }
  for (let i = 1; i < body.length; i++) if (body[i] === 47 && body[i - 1] === 42) { body[i] = 32; blanked.push(i); }
  return [script, MARK + JSON.stringify({ sizes, blanked }) + '\n', body, '*/\n'];
}
/** The recordings in a finished file, as { name: Buffer }. */
export function unpack(file) {
  const files = {}, head = file.lastIndexOf(MARK); if (head < 0) return files;
  const from = head + MARK.length, line = file.indexOf(10, from), { sizes, blanked } = JSON.parse(file.toString('utf8', from, line)), body = Buffer.from(file.subarray(line + 1));
  for (const i of blanked) body[i] = 47;
  let at = 0;
  for (const [name, n] of sizes) files[name] = body.subarray(at, at += n);
  return files;
}

import { Writable } from 'node:stream';

/** A log destination that keeps everything in memory, so tests can read it. */
export function captureLogs() {
  let text = '';
  const destination = new Writable({
    write(chunk, _encoding, done) {
      text += String(chunk);
      done();
    },
  });

  return {
    destination,
    text: () => text,
    lines: () =>
      text
        .split('\n')
        .filter((line) => line !== '')
        .map((line) => JSON.parse(line) as Record<string, any>),
  };
}

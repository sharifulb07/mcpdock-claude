const MAX_INPUT_BYTES = 32 * 1024 * 1024;

/** Reads the event Claude Code sends to a hook on standard input. */
export async function readEvent() {
  const chunks = [];
  let size = 0;
  for await (const chunk of process.stdin) {
    size += chunk.length;
    if (size > MAX_INPUT_BYTES) throw new Error("event too large");
    chunks.push(chunk);
  }
  const event = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  if (!event || typeof event !== "object") throw new Error("unexpected event");
  return event;
}

export const reply = (hookSpecificOutput) => process.stdout.write(JSON.stringify({ hookSpecificOutput }));

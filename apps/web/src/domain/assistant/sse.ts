// Server-sent events as the assistant's API sends them: "event: x\ndata: {json}\n\n" blocks.
// A fetch body arrives in arbitrary pieces, so the parser keeps what is left of a block.

export interface SseEvent {
  readonly event: string;
  readonly data: string;
}

export interface SseParser {
  /** Feeds a piece of the stream; returns the events it completed. */
  push(chunk: string): SseEvent[];
}

export function createSseParser(): SseParser {
  let buffer = "";
  return {
    push(chunk) {
      buffer += chunk.replace(/\r\n?/g, "\n");
      const out: SseEvent[] = [];
      let end = buffer.indexOf("\n\n");
      while (end !== -1) {
        const block = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        let event = "message";
        const data: string[] = [];
        for (const line of block.split("\n")) {
          if (line.startsWith(":")) continue;
          const colon = line.indexOf(":");
          const field = colon === -1 ? line : line.slice(0, colon);
          const value = colon === -1 ? "" : line.slice(colon + 1).replace(/^ /, "");
          if (field === "event") event = value;
          else if (field === "data") data.push(value);
        }
        if (data.length > 0) out.push({ event, data: data.join("\n") });
        end = buffer.indexOf("\n\n");
      }
      return out;
    },
  };
}

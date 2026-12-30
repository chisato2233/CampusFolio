import { expect, test, vi, afterEach } from "vitest";
import { ask } from "../src/api";
afterEach(() => vi.unstubAllGlobals());
const body = { question: "申请条件", chat_id: null, use_ai: true };
test("UTF-8 and JSON messages can straddle network chunks", async () => {
  const arr = new TextEncoder().encode(
    '{"type":"delta","text":"正文"}\n{"type":"done","id":1}\n',
  );
  vi.stubGlobal(
    "fetch",
    async () =>
      new Response(
        new ReadableStream({
          start(c) {
            for (const b of arr) c.enqueue(new Uint8Array([b]));
            c.close();
          },
        }),
      ),
  );
  const rows: unknown[] = [];
  await ask(body, new AbortController().signal, (event) => rows.push(event));
  expect(rows).toEqual([
    { type: "delta", text: "正文" },
    { type: "done", id: 1 },
  ]);
});
test("interruptions must not look like a saved turn", async () => {
  vi.stubGlobal(
    "fetch",
    async () => new Response('{"type":"delta","text":"段落"}\n'),
  );
  await expect(
    ask(body, new AbortController().signal, () => {}),
  ).rejects.toThrow("连接中断");
});

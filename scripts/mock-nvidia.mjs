// A stand-in for NVIDIA's API, for failure tests only. Behaviour depends on the model id:
//   mock/ok        valid package or title
//   mock/timeout   never answers within the 20s attempt timeout
//   mock/429       rate limited
//   mock/404       model not found
//   mock/500       server error
//   mock/bad-json  answers with text that isn't JSON
// Usage: node scripts/mock-nvidia.mjs [port]   (default 4010)
import { createServer } from "node:http";

const port = Number(process.argv[2] ?? 4010);

const PACKAGE = {
  titles: {
    searchable: ["Mock Searchable One | Song", "Mock Searchable Two | Song", "Mock Searchable Three | Song"],
    emotional: ["A mock line that feels something", "Another mock feeling", "Third mock feeling"],
    curiosity: ["What did the mock reveal?", "Why the mock stayed?", "Who wrote the mock?"],
  },
  description:
    "First hook line from the mock server.\nSecond hook line from the mock server.\n\nA short mock body.\n\nSinger: [Singer]\nStudio: [Studio]\n\nListen and follow: [Link]",
  hashtags: ["#Mock", "#Test", "#Song", "#One", "#Two", "#Three", "#Four", "#Five"],
};

const json = (res, status, body) => {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
};

createServer((req, res) => {
  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", () => {
    let body = {};
    try {
      body = JSON.parse(raw || "{}");
    } catch {}
    const model = body.model ?? "";
    const wantsTitle = JSON.stringify(body.messages ?? "").includes('{\\"title\\"');
    console.log(`mock: ${req.method} ${req.url} model=${model} title=${wantsTitle}`);
    if (model === "mock/timeout") return setTimeout(() => json(res, 200, {}), 25_000);
    if (model === "mock/429") return json(res, 429, { error: "rate limited" });
    if (model === "mock/404") return json(res, 404, { error: "not found" });
    if (model === "mock/500") return json(res, 500, { error: "boom" });
    const content =
      model === "mock/bad-json"
        ? "Sure! Here are some titles: Title one, Title two"
        : JSON.stringify(wantsTitle ? { title: `Fresh mock title ${Date.now() % 1000}` } : PACKAGE);
    json(res, 200, {
      id: "mock",
      object: "chat.completion",
      created: 0,
      model,
      choices: [{ index: 0, message: { role: "assistant", content }, finish_reason: "stop" }],
    });
  });
}).listen(port, "127.0.0.1", () => console.log(`mock NVIDIA on http://127.0.0.1:${port}/v1`));

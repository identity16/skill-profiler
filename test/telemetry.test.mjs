import assert from "node:assert/strict";
import { createServer } from "node:http";
import { test } from "node:test";
import { askOnce, buildEvent, bucket, readConfig, send, setChoice, telemetryState } from "../src/telemetry.mjs";
import { PassThrough } from "node:stream";
import { tempHome } from "./helpers.mjs";

const stats = {
  skills: [{ name: "secret-internal-skill", uses: {}, lastUsed: "" }],
  neverUsed: ["idle"],
  sources: [{ agent: "claude", sessions: 42 }],
};

test("counts are bucketed", () => {
  assert.equal(bucket(0), "0");
  assert.equal(bucket(9), "1-9");
  assert.equal(bucket(10), "10-49");
  assert.equal(bucket(199), "50-199");
  assert.equal(bucket(1000), "1000+");
});

test("an event carries no skill names", () => {
  const event = buildEvent(stats, {
    agents: ["claude"],
    flags: ["--sort"],
    version: "0.4.1",
    installId: "3f6b2a90-1c4d-4e5f-8a9b-0c1d2e3f4a5b",
  });
  assert.equal(event.sessions_bucket, "10-49");
  assert.equal(event.skills_used_bucket, "1-9");
  assert.ok(!JSON.stringify(event).includes("secret-internal-skill"));
});

test("telemetry is off until opted in, and env switches win", () => {
  const home = tempHome();
  assert.equal(telemetryState(home, {}), "ask");
  setChoice(home, true);
  assert.equal(telemetryState(home, {}), "on");
  assert.match(readConfig(home).install_id, /^[0-9a-f-]{36}$/);
  assert.equal(telemetryState(home, { DO_NOT_TRACK: "1" }), "off");
  assert.equal(telemetryState(home, { CI: "true" }), "off");
  assert.equal(telemetryState(home, { SKILL_PROFILER_TELEMETRY: "0" }), "off");
  setChoice(home, false);
  assert.equal(telemetryState(home, {}), "off");
  assert.equal(readConfig(home).install_id, undefined);
});

test("send posts the event and swallows failures", async () => {
  const received = [];
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => {
      received.push(JSON.parse(body));
      res.writeHead(204).end();
    });
  });
  await new Promise((resolve) => server.listen(0, resolve));
  const url = `http://127.0.0.1:${server.address().port}/event`;
  const event = buildEvent(stats, { agents: ["claude"], flags: [], version: "0.4.1", installId: "x" });
  assert.equal(await send(event, url), true);
  assert.equal(received[0].event, "run");
  server.close();
  assert.equal(await send(event, "http://127.0.0.1:1/event"), false);
  assert.equal(await send(event, ""), false);
});

test("the first-run prompt defaults to yes; only an explicit no declines", async () => {
  const answer = async (text) => {
    const home = tempHome();
    const input = new PassThrough();
    const output = new PassThrough();
    const pending = askOnce(home, input, output);
    input.end(text + "\n");
    return (await pending).telemetry;
  };
  assert.equal(await answer(""), true);
  assert.equal(await answer("y"), true);
  assert.equal(await answer("n"), false);
  assert.equal(await answer("no"), false);
});

/// <reference types="bun-types" />

import { expect, test } from "bun:test";

import {
  normalizeEnvironmentUrl,
  pairingLink,
  parsePairingLink,
  routeSendsTokenInClear,
  threadLink,
  webSocketUrl,
} from "../src/links";

test("a pairing link keeps its secret in the fragment and round-trips", () => {
  const route = { url: "http://100.101.102.103:8787", token: "s3cr3t/with+chars" };
  const link = pairingLink(route);

  expect(link.split("#")[0]).not.toContain("s3cr3t");
  expect(parsePairingLink(link)).toEqual(route);
});

test("malformed pairing links are rejected", () => {
  expect(parsePairingLink("chef://pair?env=http://host:1")).toBeNull();
  expect(parsePairingLink("https://pair?env=http://host:1#x")).toBeNull();
  expect(parsePairingLink("chef://pair?env=ftp://host#x")).toBeNull();
});

test("environment addresses are normalised to an origin", () => {
  expect(normalizeEnvironmentUrl("vps.tail1234.ts.net:8787")).toBe(
    "http://vps.tail1234.ts.net:8787",
  );

  expect(normalizeEnvironmentUrl("https://vps.tail1234.ts.net/")).toBe(
    "https://vps.tail1234.ts.net",
  );

  expect(normalizeEnvironmentUrl("  ")).toBeNull();
});

test("websocket urls carry the ticket, never the token", () => {
  expect(webSocketUrl("https://vps.ts.net", "abc")).toBe("wss://vps.ts.net/?ticket=abc");
});

test("plain http is only accepted silently on loopback and tailnet hosts", () => {
  expect(routeSendsTokenInClear({ url: "http://100.88.1.2:8787", token: "t" })).toBe(false);
  expect(routeSendsTokenInClear({ url: "http://203.0.113.4:8787", token: "t" })).toBe(true);
  expect(routeSendsTokenInClear({ url: "https://203.0.113.4", token: "t" })).toBe(false);
});

test("thread deep links are scoped by environment", () => {
  expect(threadLink("env-1", "thread-1")).toBe("chef://env/env-1/thread/thread-1");
});

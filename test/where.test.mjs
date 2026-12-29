// SPDX-License-Identifier: MIT
import assert from "node:assert/strict";
import { test } from "node:test";
import { serverName, where } from "../shell/where.mjs";

test("a server's name comes from its address", () => {
  assert.equal(serverName("Studio.tail1234.ts.net"), "studio");
  assert.equal(serverName("studio.local"), "studio");
  assert.equal(serverName("www.example.com"), "example.com");
  assert.equal(serverName("la7za.example.com"), "la7za.example.com");
  assert.equal(serverName("192.168.1.4"), "192.168.1.4");
});

test("an app on this computer has no server name; seen from another device it has the shell's", () => {
  assert.deepEqual(where("http://127.0.0.1:7878/", "localhost"), { server: null, reach: true });
  assert.deepEqual(where("http://[::1]:7878/", "127.0.0.1"), { server: null, reach: true });
  assert.deepEqual(where("https://studio.tail1.ts.net/", "127.0.0.1"), { server: "studio", reach: true });
  assert.deepEqual(where("http://127.0.0.1:7878/", "studio.tail1.ts.net"), { server: "studio", reach: false });
  assert.deepEqual(where("https://127.example.com/", "127.0.0.1").server, "127.example.com");
});

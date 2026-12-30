import assert from "node:assert/strict";
import test from "node:test";
import {
  invitationInputValue,
  parseInvitationCode,
} from "../src/utils/invitation-code.ts";

test("paste fills the field even when the copied text still needs editing", () => {
  assert.equal(invitationInputValue("K7M2"), "K7M2");
  assert.equal(invitationInputValue("AB123"), "AB123");
  assert.equal(parseInvitationCode("AB123"), null);
  assert.equal(invitationInputValue(""), "");
});

test("pasting a forwarded invitation handles labels and invisible characters", () => {
  assert.equal(
    invitationInputValue("Kodi i ftesës: k7\u200bm2p\u200e"),
    "K7M2P",
  );
  assert.equal(invitationInputValue("Kodi: K7M2P"), "K7M2P");
  assert.equal(
    invitationInputValue(
      "Ekipi · BuildMaster\u00a0· Ekipi → Bashkohu me kod\n\u2066K7M2P\u2069",
    ),
    "K7M2P",
  );
});

test("accepts a typed code or the message shared by the team screen", () => {
  assert.equal(parseInvitationCode("  k7m2p "), "K7M2P");
  assert.equal(parseInvitationCode("K7 M2 P"), "K7M2P");
  assert.equal(
    parseInvitationCode(
      "Ekipi A · BuildMaster · Ekipi → Bashkohu me kod\r\nK7M2P",
    ),
    "K7M2P",
  );
});

test("preserves long invitation codes from earlier versions", () => {
  const code = "a3".repeat(32);
  assert.equal(parseInvitationCode(code.toUpperCase()), code);
  assert.equal(
    parseInvitationCode("B · BuildMaster · Ekipi → Bashkohu me kod\n" + code),
    code,
  );
});

test("rejects unrelated clipboard text and malformed codes", () => {
  for (const value of [
    "",
    "23456",
    "ABCDE",
    "K7M2",
    "K7M2PQ",
    "1O0I2",
    "Teksti K7M2P",
    "a".repeat(63),
  ]) {
    assert.equal(parseInvitationCode(value), null);
  }
});

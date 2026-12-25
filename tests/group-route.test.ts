import assert from "node:assert/strict";
import test from "node:test";
import { groupDetailHref, selectedGroupId } from "../src/lib/group-route";
import { isGroupExpired } from "../src/lib/group-expiry";

test("group detail URLs retain the selected unique ID across route changes", () => {
  const first = "ff341691-38d3-47a8-b15b-a2c7844ee849";
  const second = "a6f06ee3-15c4-4557-880d-e26a62f6f798";

  assert.equal(groupDetailHref(first), `/groups?id=${first}`);
  assert.equal(selectedGroupId(new URLSearchParams(`id=${first}`)), first);
  assert.equal(selectedGroupId(new URLSearchParams(`id=${second}`)), second);
  assert.notEqual(selectedGroupId(new URLSearchParams(`id=${first}`)), selectedGroupId(new URLSearchParams(`id=${second}`)));
  assert.equal(selectedGroupId(new URLSearchParams()), "");
});

test("group IDs are encoded as a single query parameter value", () => {
  const id = "member/group ?#1";
  const href = groupDetailHref(id);
  assert.equal(href, "/groups?id=member%2Fgroup%20%3F%231");
  assert.equal(selectedGroupId(new URL(href, "http://localhost").searchParams), id);
});

test("only open groups expire at their invitation deadline", () => {
  const now = new Date("2026-12-25T12:00:00.000Z");
  assert.equal(isGroupExpired("open", "2026-12-25T11:59:59.000Z", now), true);
  assert.equal(isGroupExpired("open", "2026-12-25T12:00:00.000Z", now), true);
  assert.equal(isGroupExpired("open", "2026-12-25T12:00:01.000Z", now), false);
  assert.equal(isGroupExpired("ordered", "2026-12-20T00:00:00.000Z", now), false);
  assert.equal(isGroupExpired("cancelled", "2026-12-20T00:00:00.000Z", now), false);
  assert.equal(isGroupExpired("open", null, now), false);
});

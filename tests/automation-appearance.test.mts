import test from "node:test";
import assert from "node:assert/strict";
import {
  automationPages,
  publicAutomation,
} from "../lib/public-website/automation.ts";
import {
  readWebsiteContent,
  parseWebsiteForm,
} from "../lib/public-website/content.ts";

test("Automation rejects invalid colours and off-site destinations", () => {
  const defaults = readWebsiteContent("automation", {
    pageColor: "url(javascript:bad)",
    photoMode: "bad",
  });
  assert.equal(defaults.pageColor, "#ffffff");
  assert.equal(defaults.photoMode, "show");
  const form = new FormData();
  for (const [key, value] of Object.entries(defaults))
    if (typeof value === "string") form.set(key, value);
  assert.ok(parseWebsiteForm("automation", form).content);
  for (const [key, value] of [
    ["facebook", "https://facebook.com.example.org"],
    ["heroColor", "red"],
    ["whatsapp", "abc"],
    ["mapLink", "javascript:alert(1)"],
  ]) {
    form.set(key, value);
    assert.ok(parseWebsiteForm("automation", form).error);
    form.set(key, String(defaults[key as keyof typeof defaults]));
  }
});
test("Only visible approved pages and contact fields leave the editor", () => {
  const faq = { title: "FAQ", slug: "faq", body: "Questions", visible: true };
  assert.equal(automationPages([faq, faq]), null);
  assert.equal(automationPages([{ ...faq, slug: "../admin" }]), null);
  const store = readWebsiteContent("automation", {
    pages: [
      faq,
      { ...faq, visible: false, slug: "private", body: "unpublished" },
    ],
    contactVisibility: "hide",
    email: "private@example.invalid",
    aboutVisibility: "hide",
    aboutBody: "unpublished",
    pageColor: "#141414",
  });
  const data = publicAutomation(store);
  assert.deepEqual(data.pages, [faq]);
  assert.equal(data.pageColor, "#141414");
  assert.doesNotMatch(JSON.stringify(data), /unpublished|private/);
});

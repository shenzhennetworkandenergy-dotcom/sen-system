import { strict as assert } from "node:assert";
import { test } from "node:test";
import { normalizeRecruitmentTemplate, recruitmentTemplatePdfHref } from "../lib/hr/recruitment-template-design.ts";

test("each document opens its own saved sample", () => {
  assert.equal(recruitmentTemplatePdfHref("application", 3), "/admin/hr/recruitment/templates/sample/application?version=3");
  assert.equal(recruitmentTemplatePdfHref("visiting-card", 2, true), "/admin/hr/recruitment/templates/sample/visiting-card?version=2&download=1");
});

test("a saved card design keeps the employee text clear of the selected photo", () => {
  const left = normalizeRecruitmentTemplate("id-card", { photoSide: "left", textLeft: 5, textWidth: 100 });
  assert.equal(left.textLeft, 28);
  assert.equal(left.textLeft + left.textWidth, 97);
  const right = normalizeRecruitmentTemplate("id-card", { photoSide: "right", textLeft: 50, textWidth: 100 });
  assert.equal(right.textLeft + right.textWidth, 74);
});

test("company contact lines can be omitted while office-only employee email is opt-in", () => {
  const design = normalizeRecruitmentTemplate("visiting-card", { contactLine: "", addressLine: "  ", photoSide: "right" });
  assert.equal(design.contactLine, "");
  assert.equal(design.addressLine, "");
  assert.equal(design.showWorkEmail, false);
  assert.equal(design.photoSide, "none");
});

test("format values used in print CSS are normalized to safe colors, dimensions and alignment", () => {
  const template = normalizeRecruitmentTemplate("application", {
    ink: "</style><script>", accent: "#003366", columns: 1, alignment: "center; color:red", nameSize: Number.NaN,
  });
  assert.equal(template.ink, "#14223b");
  assert.equal(template.accent, "#003366");
  assert.equal(template.columns, 1);
  assert.equal(template.alignment, "left");
  assert.equal(template.nameSize, 12);
});

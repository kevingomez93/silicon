import { test, expect } from "@playwright/test";

test("Blender layers, ray picking and live execution stay registered in cinematic mode", async ({
  page,
}) => {
  const failures: string[] = [];
  page.on("pageerror", (err) => failures.push(err.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") failures.push(msg.text());
  });
  await page.goto("/");
  const canvas = page.locator(".stage canvas");
  await expect(canvas).toHaveAttribute("data-model", "blender", {
    timeout: 15000,
  });
  const alu = page.locator('[data-unit="alu"]');
  const center = await alu.boundingBox();
  const layers = page.getByLabel("View layers");
  await layers.click();
  await page.getByRole("button", { name: "Labels", exact: true }).click();
  await layers.click();
  await page.mouse.click(
    center!.x + center!.width / 2,
    center!.y + center!.height / 2,
  );
  await expect(page.locator(".info")).toContainText("Arithmetic Logic Unit");
  await page.getByLabel("Close details").click();
  await layers.click();
  await page.getByRole("button", { name: "Labels", exact: true }).click();
  await page
    .getByRole("button", { name: "Exploded view", exact: true })
    .first()
    .click();
  await page.getByLabel("Layer spacing").press("End");
  await layers.click();
  await expect
    .poll(async () => (await alu.boundingBox())!.y)
    .toBeLessThan(center!.y - 35);
  await page.getByLabel("Cinematic mode", { exact: true }).click();
  await expect(page.locator(".viewport")).toHaveClass(/film/);
  await page.keyboard.press("F10");
  await expect(page.locator(".packet:visible").first()).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("reg-1")).toContainText("0x0000000A");
  expect(failures).toEqual([]);
});

test("a missing GLB keeps the procedural scene and simulator usable", async ({
  page,
}) => {
  await page.route("**/models/silicon.glb", (r) => r.fulfill({ status: 404 }));
  await page.goto("/");
  await expect(page.locator(".stage canvas")).toHaveAttribute(
    "data-model",
    "procedural",
    { timeout: 15000 },
  );
  await page.getByRole("button", { name: "ALU", exact: true }).click();
  await expect(page.locator(".info")).toContainText("Arithmetic Logic Unit");
  await page.getByLabel("Clock frequency").selectOption("0");
  await page.getByRole("button", { name: "Run", exact: true }).click();
  await expect(page.getByTestId("reg-4")).toContainText("0x0000001E");
});

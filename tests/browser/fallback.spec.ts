import { test, expect, type Page } from "@playwright/test";
const button = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });
const status = (p: Page) => p.locator(".status .dot");
const errors: string[] = [];
test.beforeEach(async ({ page }) => {
  errors.length = 0;
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() =>
    Reflect.deleteProperty(Navigator.prototype, "gpu"),
  );
  await page.goto("/");
  await expect(status(page)).toHaveText("Ready");
  await expect(page.locator(".stage canvas")).toBeVisible({ timeout: 15000 });
  await expect(page.locator(".monaco-editor")).toBeVisible();
});
test.afterEach(() => expect(errors).toEqual([]));
test("renders labels and focuses a component", async ({ page }) => {
  await expect(page.locator("footer")).toContainText("WebGL 2");
  await button(page, "Decoder").dblclick();
  await expect(page.locator(".camera")).toContainText("200%");
});

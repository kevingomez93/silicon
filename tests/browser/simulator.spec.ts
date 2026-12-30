import lessons from "../../examples/catalog.json" with { type: "json" };
import { test, expect, type Page } from "@playwright/test";
const button = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });
const status = (p: Page) => p.locator(".status .dot");
const errors: string[] = [];
test.beforeEach(async ({ page }) => {
  errors.length = 0;
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await expect(status(page)).toHaveText("Ready");
  await expect(page.locator(".stage canvas")).toBeVisible({ timeout: 15000 });
  await expect(page.locator(".monaco-editor")).toBeVisible();
});
test.afterEach(() => expect(errors).toEqual([]));
test("step, inspect ADD, finish, inspect RAM, reset", async ({ page }) => {
  for (let i = 1; i <= 3; i++) {
    await button(page, "Step").click();
    await expect(page.getByTestId("cycle")).toHaveText(String(i));
  }
  await expect(page.getByText("10 + 20 = 30", { exact: true })).toBeVisible();
  await page.locator('[data-unit="alu"].hot').waitFor({ timeout: 4000 });
  await button(page, "ALU").click();
  await expect(page.locator(".info")).toContainText("0x0000001E");
  await button(page, "Close details").click();
  await page.getByLabel("Clock frequency").selectOption("10");
  await button(page, "Run").click();
  await expect(status(page)).toHaveText("Halted");
  await expect(page.getByTestId("cycle")).toHaveText("6");
  for (const [i, n] of [0, 10, 20, 30, 30].entries())
    await expect(
      page
        .getByTestId("reg-" + i)
        .locator("span")
        .last(),
    ).toHaveText(String(n));
  await button(page, "Memory").click();
  await expect(page.getByTestId("mem-0")).toContainText("0x0000001E");
  await button(page, "Event log").click();
  await expect(page.locator(".log>div")).toHaveCount(6);
  await button(page, "Reset").click();
  await expect(page.getByTestId("mem-0")).toContainText("0x00000000");
  await expect(status(page)).toHaveText("Ready");
});
test("pause and resume at breakpoint", async ({ page }) => {
  await button(page, "Run").click();
  await button(page, "Pause").click();
  await expect(status(page)).toHaveText("Paused");
  await page
    .locator(".line-numbers")
    .getByText("6", { exact: true })
    .or(page.locator(".line-numbers").filter({ hasText: /^6$/ }))
    .first()
    .click();
  await button(page, "Run").click();
  await expect(status(page)).toHaveText("Breakpoint");
  await expect(page.getByTestId("cycle")).toHaveText("2");
  await page.getByLabel("Clock frequency").selectOption("0");
  await button(page, "Run").click();
  await expect(status(page)).toHaveText("Halted");
});
test("edit, diagnose, compile and run a replacement program", async ({
  page,
}) => {
  const replace = async (s: string) => {
    await page.locator(".monaco-editor .view-lines").click();
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.insertText(s);
    await page.locator(".compile button").first().click();
  };
  await replace("ADD x33, x1, x2");
  await expect(page.locator(".source > [role=alert]")).toContainText(
    "Unknown register",
  );
  await replace("ADDI x5, x0, 42\nSW x5, 4(x0)\nEBREAK");
  await expect(status(page)).toHaveText("Ready");
  await page.getByLabel("Clock frequency").selectOption("0");
  await button(page, "Run").click();
  await expect(status(page)).toHaveText("Halted");
  await expect(page.getByTestId("reg-5")).toContainText("0x0000002A");
  await button(page, "Memory").click();
  await expect(page.getByTestId("mem-4")).toContainText("0x0000002A");
  await page.getByLabel("Example program").selectOption("Fibonacci Sequence");
  await expect(status(page)).toHaveText("Ready");
  await button(page, "Run").click();
  await expect(page.getByTestId("mem-0")).toContainText("0x00000037");
});
test("orbit, zoom, label visibility and cinematic mode", async ({ page }) => {
  const alu = page.locator('[data-unit="alu"]');
  const before = await alu.boundingBox();
  await page.mouse.move(520, 208);
  await page.mouse.down();
  await page.mouse.move(650, 252, { steps: 12 });
  await page.mouse.up();
  await expect
    .poll(async () => Math.abs((await alu.boundingBox())!.x - before!.x))
    .toBeGreaterThan(4);
  await button(page, "Zoom in").click();
  await expect(page.locator(".camera")).toContainText("122%");
  await page.getByLabel("View layers").click();
  await button(page, "Labels").click();
  await expect(alu).toBeHidden();
  await button(page, "Cinematic mode").click();
  await expect(page.locator("header")).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(page.locator("header")).toBeVisible();
});
test("runtime fault keeps the previous valid cycle and reset clears it", async ({
  page,
}) => {
  await page.locator(".monaco-editor .view-lines").click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.insertText("LI x1, 9\nSW x1, 2(x0)\nEBREAK");
  await page.getByLabel("Clock frequency").selectOption("0");
  await button(page, "Run").click();
  await expect(page.locator(".source > [role=alert]")).toContainText(
    "Misaligned",
  );
  await expect(page.getByTestId("cycle")).toHaveText("1");
  await expect(page.getByTestId("reg-1")).toContainText("0x00000009");
  await button(page, "Reset").click();
  await expect(status(page)).toHaveText("Ready");
  await expect(page.getByTestId("cycle")).toHaveText("0");
});

test("run every lesson on the live CPU and verify the catalog results", async ({
  page,
}) => {
  test.setTimeout(90000);
  await page.getByLabel("Clock frequency").selectOption("0");
  const selector = page.getByLabel("Example program");
  await expect(selector.locator("option")).toHaveCount(18);
  for (const lesson of lessons) {
    await selector.selectOption(lesson.title);
    await expect(status(page)).toHaveText("Ready");
    if (lesson.file === "bubble_sort") {
      await button(page, "Memory").click();
      await expect(page.getByTestId("mem-0")).toContainText("0x00000005");
      await page
        .locator(".inspect")
        .getByRole("button", { name: "Registers" })
        .click();
    }
    await button(page, "Run").click();
    await expect(status(page), lesson.title).toHaveText("Halted");
    for (const [reg, value] of Object.entries(lesson.registers))
      await expect(
        page
          .getByTestId("reg-" + reg)
          .locator("span")
          .last(),
        lesson.title,
      ).toHaveText(String(value));
    if (lesson.words.length) {
      await button(page, "Memory").click();
      for (const [i, value] of lesson.words.entries())
        await expect(
          page
            .getByTestId("mem-" + i * 4)
            .locator("span")
            .last(),
        ).toHaveText(String(value));
      await page
        .locator(".inspect")
        .getByRole("button", { name: "Registers" })
        .click();
    }
    await expect(page.locator(".stage canvas")).toBeVisible();
  }
});

test("guided breakpoint, binary inspection and two-word source stepping", async ({
  page,
}) => {
  await page.getByLabel("Clock frequency").selectOption("0");
  await page.getByLabel("Example guide").click();
  await button(page, "Set breakpoint on line 6").click();
  await button(page, "Run").click();
  await expect(status(page)).toHaveText("Breakpoint");
  await expect(page.getByTestId("cycle")).toHaveText("2");
  await page.locator(".listing .current").click();
  await expect(page.locator(".encoding")).toContainText(
    "Line 6 · R-type · 0x002081B3",
  );
  await expect(page.locator(".bits")).toHaveText(
    (0x002081b3).toString(2).padStart(32, "0"),
  );
  await expect(page.locator(".fields")).toContainText("rd x3");
  await button(page, "Close encoding").click();
  await page.getByTitle("Switch encoding").click();
  await expect(page.locator(".listing .current")).toHaveText(
    "00000000 00100000 10000001 10110011",
  );
  await page.getByLabel("Example program").selectOption("Hello CPU");
  await expect(status(page)).toHaveText("Ready");
  await page
    .locator(".line-numbers")
    .filter({ hasText: /^4$/ })
    .first()
    .click();
  await button(page, "Run").click();
  await expect(status(page)).toHaveText("Breakpoint");
  await expect(page.getByTestId("cycle")).toHaveText("0");
  await button(page, "Run").click();
  await expect(status(page)).toHaveText("Halted");
  await expect(page.getByTestId("reg-10")).toContainText("0x00000048");
});

// The demo's golden path, as a judge would click it: map, call-first list, farm card, Hindi thread, booking,
// satellite result; then the queue, dispatch, verify and ledger screens; then the whole UI in Hindi; then a phone.
import { expect, test, type Page } from "@playwright/test";

async function openMap(page: Page, query = "?d=27") {
  await page.goto(`/${query}`);
  // The world and both seasons build after the first paint; the five field figures appear once they are done.
  await expect(page.locator(".figures li")).toHaveCount(5, { timeout: 30_000 });
  await expect(page.locator(".figures-value").first()).not.toContainText(/^0 /, { timeout: 30_000 });
}

test("a farmer is reached, booked and verified from the map", async ({ page }) => {
  await openMap(page);
  await expect(page.locator(".calls-row").first()).toBeVisible();

  await page.locator(".calls-row").first().click();
  const card = page.locator(".notebook-card");
  await expect(card).toBeVisible();
  await expect(card.getByText("Straw lying")).toBeVisible();
  await expect(page).toHaveURL(/farm=\d+/);

  await card.getByRole("button", { name: "Message farmer" }).click();
  const phone = page.locator(".phone");
  await expect(phone).toBeVisible();
  await expect(phone.locator(".bubble--kanak").first()).toContainText("कनक से संदेश");

  await phone.locator(".chip-key", { hasText: "2 सुपर सीडर" }).click();
  await expect(phone.locator(".bubble--farmer")).toContainText("सुपर सीडर");
  await expect(phone.locator(".bubble--kanak").nth(1)).toContainText("बुक हो गया");
  await expect(phone.locator(".bubble--kanak").nth(2)).toContainText("Sentinel-2");

  // English for the farmer too.
  await phone.getByRole("radio", { name: "EN" }).click();
  await expect(phone.locator(".bubble--kanak").first()).toContainText("this is Kanak");
});

test("Book machine opens the thread already answered", async ({ page }) => {
  await openMap(page);
  await page.locator(".calls-row").first().click();
  await page.locator(".notebook-card").getByRole("button", { name: "Book machine" }).click();
  const phone = page.locator(".phone");
  await expect(phone.locator(".bubble--farmer")).toContainText("2 सुपर सीडर");
  await expect(phone.locator(".bubble--kanak").nth(1)).toContainText("बुक हो गया");
});

test("without Kanak burns more than with, on the same season", async ({ page }) => {
  await openMap(page, "?d=40");
  const burntWith = await page.locator(".figures li:nth-child(5) .figures-value").innerText();
  await page.getByRole("radio", { name: "Without Kanak" }).click();
  await expect(page.locator(".compare")).toContainText("with Kanak");
  const burntWithout = await page.locator(".figures li:nth-child(5) .figures-value").innerText();
  const num = (s: string) => Number(s.replace(/[^\d]/g, ""));
  expect(num(burntWithout)).toBeGreaterThan(num(burntWith));
});

test("queue, dispatch, verify and ledger all load with data", async ({ page }) => {
  await page.goto("/queue?d=27");
  await expect(page.getByRole("heading", { name: "The 72-hour queue" })).toBeVisible({ timeout: 30_000 });
  await expect(page.locator("table tbody tr").first()).toBeVisible({ timeout: 30_000 });

  await page.goto("/dispatch?d=30&chc=0");
  await expect(page.getByText("Today's machine plan")).toBeVisible({ timeout: 30_000 });
  await expect(page.locator(".job-sheet table tbody tr").first()).toBeVisible({ timeout: 30_000 });

  await page.goto("/verify?d=40&farm=68074");
  await expect(page.getByRole("heading", { name: "No-burn record" })).toBeVisible({ timeout: 30_000 });
  await expect(page.locator(".stamp-verdict")).toContainText("Burn scar found");
  await expect(page.locator(".chip-frame img").first()).toBeVisible();

  await page.goto("/verify?d=60&farm=31634");
  await expect(page.locator(".stamp-verdict")).toContainText("Clean", { timeout: 30_000 });
  await expect(page.locator(".stamp-outcome")).toContainText("₹1,200 × 7");

  await page.goto("/ledger?d=60");
  await expect(page.getByRole("heading", { name: "The season ledger" })).toBeVisible({ timeout: 30_000 });
  await expect(page.locator(".hero-value")).toHaveText(/^\d{1,2},\d{3}$/, { timeout: 30_000 });
  await expect(page.locator(".chart-legend")).toContainText("Without Kanak");
});

test("the whole interface switches to Hindi", async ({ page }) => {
  await openMap(page, "?d=27&lang=hi");
  await expect(page.getByRole("heading", { name: "आज पूरे नक्शे पर" })).toBeVisible();
  const nav = page.getByRole("navigation", { name: "Screens" });
  await expect(nav.getByRole("link", { name: "सूची", exact: true })).toBeVisible();
  await nav.getByRole("link", { name: "बही", exact: true }).click();
  await expect(page.getByRole("heading", { name: "सीज़न की बही" })).toBeVisible({ timeout: 30_000 });
});

test("the map screen works at phone width", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openMap(page);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await expect(page.getByRole("radio", { name: "हिं" })).toBeVisible();
});

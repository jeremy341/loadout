import { expect, test } from "@playwright/test";
import { actAs, REVIEW_BASE } from "./reviewer-helpers";

test.use({ baseURL: REVIEW_BASE });

test("tickets reloads through the reviewer gate when the session is lost", async ({ context, page }) => {
  await actAs(context, "helper");
  // The local server can default to an owner when the preview cookie is absent.
  // Switch to the explicit signed-out state immediately before the first list request.
  await page.addInitScript(() => {
    const fetch = window.fetch.bind(window);
    window.fetch = (input, init) => {
      if (typeof input === "string" && input.startsWith("/api/tickets?")) {
        document.cookie = "loadout_preview_role=none; path=/";
      }
      return fetch(input, init);
    };
  });

  const listDenied = page.waitForResponse((response) =>
    new URL(response.url()).pathname === "/api/tickets" && response.status() === 404,
  );
  const deniedPage = page.waitForResponse((response) =>
    response.request().isNavigationRequest() &&
    new URL(response.url()).pathname === "/tickets" &&
    response.status() === 404,
  );

  await page.goto("/tickets", { waitUntil: "commit" });
  await listDenied;
  await deniedPage;
  await expect(page).toHaveURL("/tickets");
});

test("notify previews a draft with delivery disabled", async ({ context, page }) => {
  await actAs(context, "owner");
  await page.goto("/notify");

  await expect(page.getByText("Nothing is sent yet.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Sending unavailable" })).toBeDisabled();
  await page.getByLabel("Title").fill("A builder update");
  await expect(page.getByText("A builder update", { exact: true })).toBeVisible();
});

test("community goals shows the participant Era preview and keeps the owner action", async ({ context, page }) => {
  await actAs(context, "owner");
  await page.goto("/community-goals");

  await expect(page.getByText("1,240 of 2,000 Era Points")).toBeVisible();
  await expect(page.getByRole("progressbar", { name: "Electrification Era progress" })).toHaveAttribute("aria-valuenow", "62");
  await expect(page.getByText("760 more to hit the goal")).toBeVisible();
  await expect(page.getByRole("button", { name: "Close Era", exact: true })).toBeEnabled();
});

import { expect, test } from "@playwright/test";
import { signInAsMockUser } from "./helpers";

test("GitHub status waits for the client session and authenticates once", async ({ page, context }) => {
  await signInAsMockUser(context);
  const statusResponses: number[] = [];
  page.on("response", (response) => {
    if (new URL(response.url()).pathname === "/api/github/status") statusResponses.push(response.status());
  });

  const statusResponse = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/github/status");
  await page.goto("/dashboard/github");
  const response = await statusResponse;

  expect(response.status()).toBe(200);
  expect(response.request().headers().authorization).toBe("Bearer playwright-session-token");
  await expect(page.getByText(/Checking your GitHub connection/)).toHaveCount(0);
  expect(statusResponses).not.toContain(401);
});

import { expect, test } from "@playwright/test";
import { gotoWithDevRetry, MOCK_USER_ID, seedMockPlans, signInAsMockUser } from "./helpers";

test.setTimeout(240_000);

test("Interview Coach renders for entitled candidates and remains available to admins", async ({
  page,
  context,
}) => {
  seedMockPlans({ [MOCK_USER_ID]: "full_package" });
  await signInAsMockUser(context);

  await gotoWithDevRetry(page, "/dashboard/interviews");
  await expect(page).toHaveURL(/\/dashboard\/interviews$/, { timeout: 30_000 });
  await expect(page.getByRole("heading", { name: "Interview Coach" })).toBeVisible();
  await expect(page.getByText("You control every practice round")).toBeVisible();
  await expect(page.getByTestId("interview-workspace")).toBeVisible();

  await gotoWithDevRetry(page, "/dashboard/admin/interviews");
  await expect(
    page.getByRole("heading", { name: "Admin console" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Interview Coach preview" }),
  ).toBeVisible();
  await expect(
    page.getByText("Candidate experience is active"),
  ).toBeVisible();
  await expect(page.getByTestId("interview-workspace")).toBeVisible();
  await expect(page.getByTestId("interview-analytics")).toBeVisible();
  await expect(page.getByTestId("interview-planner")).toBeVisible();
});

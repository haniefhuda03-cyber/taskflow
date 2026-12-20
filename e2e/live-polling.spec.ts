import { expect, test, type Page } from "@playwright/test";

test.use({ channel: "chrome", baseURL: "http://localhost:3120" });

test("the sign-in screen stays idle until playback is requested", async ({ page }) => {
  let sessions = 0;
  let videos = 0;
  await page.clock.install();
  await page.route("**/api/v1/auth/get-session", route => {
    sessions++;
    return route.fulfill({ contentType: "application/json", body: "null" });
  });
  page.on("request", request => {
    if (request.url().endsWith("/team-at-work.mp4")) videos++;
  });
  await page.goto("/");
  const play = page.getByRole("button", { name: "Play video" });
  await expect(play).toBeVisible();
  await page.clock.fastForward(6 * 60_000);
  expect(sessions).toBe(1);
  expect(videos).toBe(0);
  await play.click();
  await expect.poll(() => videos).toBeGreaterThan(0);
  await expect(page.getByRole("button", { name: "Pause video" })).toBeVisible();
});

async function signedInPage(page: Page, workspace?: { id: string; name: string }) {
  const user = { id: "11111111-1111-4111-8111-111111111001", name: "QA", email: "qa@example.com" };
  const state = { signedIn: true, memberships: workspace ? [{ role: "MEMBER", workspace }] : [] };
  const counts = { session: 0, profile: 0, inbox: 0 };
  await page.clock.install();
  await page.route("**/api/v1/**", async route => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/v1/auth/get-session") {
      counts.session++;
      return route.fulfill({ contentType: "application/json", body: JSON.stringify(state.signedIn ? { user } : null) });
    }
    if (path === "/api/v1/me") {
      counts.profile++;
      return route.fulfill({ json: { data: {
        ...user, memberships: state.memberships, serverZone: "UTC", serverTime: new Date().toISOString(),
      } } });
    }
    if (path === "/api/v1/me/notifications") {
      counts.inbox++;
      return route.fulfill({ json: { data: { entries: [], preferences: [] } } });
    }
    return route.abort();
  });
  return { state, counts };
}

test("the inbox shares one timer and session changes bypass the interval", async ({ page }) => {
  const { state, counts } = await signedInPage(page);
  await page.goto("/inbox");
  await expect(page.getByRole("heading", { name: "Notifications", exact: true })).toBeVisible();
  await page.clock.fastForward(110_000);
  expect(counts).toEqual({ session: 1, profile: 1, inbox: 1 });
  await page.clock.fastForward(15_000);
  await expect.poll(() => counts.inbox).toBe(2);
  await page.clock.fastForward(180_000);
  await expect.poll(() => counts.profile).toBe(2);
  expect(counts.session).toBe(2);
  state.signedIn = false;
  await page.evaluate(() => {
    const channel = new BroadcastChannel("taskflow.sync");
    channel.postMessage("session");
    channel.close();
  });
  await expect(page.getByRole("button", { name: "Sign in", exact: true })).toBeVisible();
  expect(counts.profile).toBe(2);
});

test("denied workspace access triggers an immediate membership check", async ({ page }) => {
  const workspace = { id: "88888888-8888-4888-8888-888888888001", name: "QA team" };
  const { state, counts } = await signedInPage(page, workspace);
  await page.route("**/workspaces/" + workspace.id + "/members", route => {
    state.memberships = [];
    return route.fulfill({ status: 403, json: { error: { code: "FORBIDDEN_RESOURCE" } } });
  });
  await page.goto("/members");
  // Initial profile, 403 refresh, then a clean page load to discard workspace data.
  await expect.poll(() => counts.profile).toBe(3);
  await expect(page.getByRole("heading", { name: "Start a shared board" })).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem("tf.workspace"))).toBeNull();
});

test("queued reports retain manual refresh without rapid polling", async ({ page }) => {
  await signedInPage(page);
  const ticket = { id: "99999999-9999-4999-8999-999999999001", state: "pending", mailEnabled: true };
  let checks = 0;
  await page.route("**/support/bugs", route => route.fulfill({ json: { data: ticket } }));
  await page.route("**/support/bugs/" + ticket.id, route => {
    checks++;
    return route.fulfill({ json: { data: ticket } });
  });
  await page.goto("/support");
  for (const field of ["title", "description", "steps", "expected"])
    await page.locator('form [name="' + field + '"]').fill("Local test");
  await page.getByRole("button", { name: "Submit report" }).click();
  const refresh = page.getByRole("button", { name: "Check delivery status" });
  await expect(refresh).toBeVisible();
  await page.clock.fastForward(90_000);
  expect(checks).toBe(0);
  await page.clock.fastForward(35_000);
  await expect.poll(() => checks).toBe(1);
  ticket.state = "sent";
  await refresh.click();
  await expect(page.getByText(/Accepted by the email provider/)).toBeVisible();
  await page.clock.fastForward(180_000);
  expect(checks).toBe(2);
});

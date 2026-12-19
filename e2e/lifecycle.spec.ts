import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";

test("Account deletion, logbook privacy, trash and disabled delivery", async ({
  playwright,
}) => {
  const origin = "http://localhost:3120";
  const api = await playwright.request.newContext({
    baseURL: origin + "/api/v1/",
    extraHTTPHeaders: { Origin: origin },
  });
  const password = randomUUID();
  expect(
    (
      await api.post("auth/sign-up/email", {
        data: {
          name: "Account test",
          email: randomUUID() + "@example.invalid",
          password,
        },
      })
    ).ok(),
  ).toBeTruthy();
  const w = (
    await (await api.post("workspaces", { data: { name: "Lifecycle" } })).json()
  ).data;
  const project = "workspaces/" + w.id;
  const t = (
    await (await api.post("me/tasks", { data: { title: "Personal" } })).json()
  ).data;
  expect((await api.delete("me/tasks/" + t.id)).ok()).toBeTruthy();
  expect(
    (await api.patch("me/tasks/" + t.id, { data: { restore: true } })).ok(),
  ).toBeTruthy();
  const entry = {
    day: "2026-12-18",
    accomplishments: "Progress",
    submitted: true,
    version: 0,
    taskIds: [t.id],
  };
  expect((await api.post("me/logbooks", { data: entry })).status()).toBe(201);
  expect(
    (await api.post(project + "/logbooks", { data: entry })).status(),
  ).toBe(404);
  expect((await api.get(project + "/logbooks")).ok()).toBeTruthy();
  expect(
    (
      await api.patch("me/preferences", {
        data: { scope: "all", settings: { enabled: false } },
      })
    ).status(),
  ).toBe(200);
  expect(
    (await (await api.get("me/notifications")).json()).data.preferences[0]
      .settings.enabled,
  ).toBe(false);
  expect((await api.delete("me", { data: { password } })).status()).toBe(409);
  expect(
    (
      await api.delete(project, {
        data: { password: "unrelated", name: w.name },
      })
    ).status(),
  ).toBe(403);
  expect(
    (await api.delete(project, { data: { password, name: w.name } })).status(),
  ).toBe(200);
  expect((await api.delete("me", { data: { password } })).status()).toBe(200);
  expect((await api.get("me")).status()).toBe(401);
  await api.dispose();
});

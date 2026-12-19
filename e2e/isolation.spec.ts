import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";

const root = "http://localhost:3120";
test("Private tasks, workspaces, access revocation and scoped Scrum", async ({
  playwright,
}) => {
  test.setTimeout(120000);
  const suffix = randomUUID();
  const make = async (name: string) => {
    const api = await playwright.request.newContext({
      baseURL: root + "/api/v1/",
      extraHTTPHeaders: { Origin: root },
    });
    const signup = await api.post("auth/sign-up/email", {
      data: {
        name,
        email: name + "-" + suffix + "@example.invalid",
        password: randomUUID(),
      },
    });
    expect(signup.ok()).toBeTruthy();
    const me = await api.get("me");
    expect(me.status()).toBe(200);
    const profile = (await me.json()).data;
    expect(profile.memberships).toHaveLength(0);
    expect(profile.serverZone).toBe("Asia/Jakarta");
    return { api, id: profile.id };
  };
  const a = await make("Adele"),
    b = await make("Bo"),
    c = await make("Cam");
  const create = async (name: string, api = a.api) => {
    const res = await api.post("workspaces", { data: { name } });
    expect(res.status(), await res.text()).toBe(201);
    return "workspaces/" + (await res.json()).data.id;
  };
  const x = await create("Studio A"),
    y = await create("Studio B"),
    z = await create("Independent", b.api);
  const code = async (action: string) =>
    (await (await a.api.post(x + "/join-code", { data: { action } })).json())
      .data.code;
  const first = await code("enable");
  await code("disable");
  const join = (key: string, api = b.api) =>
    api.post("workspaces/join", { data: { code: key } });
  expect((await join(first)).status()).toBe(403);
  const second = await code("reset");
  expect((await join(first)).status()).toBe(403);
  expect((await (await join(second)).json()).data.role).toBe("VIEWER");
  expect((await c.api.get(x + "/members")).status()).toBe(403);
  expect(
    (await b.api.post(x + "/tasks", { data: { title: "Invalid" } })).status(),
  ).toBe(403);
  const task = await b.api.post("me/tasks", {
    data: {
      title: "Classified",
      category: "Home",
      checklist: [{ title: "Plan", done: false }],
    },
  });
  expect(task.status(), await task.text()).toBe(201);
  const privateId = (await task.json()).data.id;
  expect(
    (
      await a.api.patch("me/tasks/" + privateId, { data: { status: "DONE" } })
    ).status(),
  ).toBe(404);
  expect((await a.api.delete("me/tasks/" + privateId)).status()).toBe(404);
  expect(await (await a.api.get("me/tasks")).text()).not.toContain(
    "Classified",
  );
  const draft = {
    day: "2026-12-18",
    accomplishments: "Daily note",
    submitted: false,
    version: 0,
  };
  const log = await b.api.post(x + "/logbooks", { data: draft });
  expect(log.status(), await log.text()).toBe(201);
  expect(await (await a.api.get(x + "/logbooks")).text()).not.toContain(
    "Daily note",
  );
  expect(
    (
      await b.api.post(x + "/logbooks", {
        data: { ...draft, submitted: true, version: 1 },
      })
    ).status(),
  ).toBe(201);
  expect((await b.api.post(x + "/logbooks", { data: draft })).status()).toBe(
    409,
  );
  expect(await (await a.api.get(x + "/logbooks")).text()).toContain(
    "Daily note",
  );
  expect(
    (
      await b.api.post(z + "/logbooks", {
        data: { ...draft, taskIds: [privateId] },
      })
    ).status(),
  ).toBe(404);
  expect(
    (
      await b.api.patch(x + "/members/" + b.id, { data: { role: "MEMBER" } })
    ).status(),
  ).toBe(403);
  expect(
    (
      await a.api.patch(x + "/members/" + b.id, { data: { role: "MEMBER" } })
    ).status(),
  ).toBe(200);
  for (const project of [x, y]) {
    const t = await a.api.post(project + "/tasks", {
      data: { title: "Scoped " + project },
    });
    expect(t.status(), await t.text()).toBe(201);
    expect((await t.json()).data.code).toBe("TSK-101");
    const sprint = await a.api.post(project + "/sprints", {
      data: {
        name: "Iteration",
        startDate: "2027-02-01T00:00:00.000Z",
        endDate: "2027-02-14T00:00:00.000Z",
      },
    });
    expect(sprint.status(), await sprint.text()).toBe(201);
    const activation = await a.api.post(
      project + "/sprints/" + (await sprint.json()).data.id + "/activate",
      { data: {} },
    );
    expect(activation.ok(), await activation.text()).toBeTruthy();
  }
  const list = await b.api.get(x + "/tasks");
  expect(list.status(), await list.text()).toBe(200);
  const shared = (await list.json()).data;
  expect(shared).toHaveLength(1);
  expect((await a.api.get(y + "/tasks/" + shared[0].id)).status()).toBe(404);
  expect(
    (
      await a.api.post(x + "/tasks", {
        data: { title: "Invalid assignee", assigneeId: c.id },
      })
    ).status(),
  ).toBe(403);
  expect((await b.api.get("tasks")).status()).toBe(403);
  expect(
    (
      await a.api.patch(x + "/members/" + b.id, { data: { suspended: true } })
    ).status(),
  ).toBe(200);
  expect((await b.api.get(x + "/tasks")).status()).toBe(403);
  expect((await join(second)).status()).toBe(403);
  expect((await a.api.delete(x + "/members/" + b.id)).ok()).toBeTruthy();
  expect((await join(second, c.api)).status()).toBe(403);
  expect((await b.api.get("me/tasks")).status()).toBe(200);
  for (const person of [a, b, c]) await person.api.dispose();
});

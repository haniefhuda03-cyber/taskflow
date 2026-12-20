import { configureRuntime } from "../../netlify/runtime.mjs";

export const config = { schedule: "*/30 * * * *" };

export default async function runScheduledJobs(_request, context) {
  if (!configureRuntime(context)) return;
  const { Reminders } = await import("../src/domain/reminders.js");
  const { PrismaService } = await import("../src/prisma/prisma.service.js");
  const db = new PrismaService();
  try {
    const jobs = new Reminders(db);
    const results = await Promise.allSettled([jobs.tickets(), jobs.scan(new Date())]);
    if (results.some(result => result.status === "rejected")) {
      throw Error("TaskFlow scheduled delivery failed.");
    }
  } finally {
    await db.$disconnect();
  }
}

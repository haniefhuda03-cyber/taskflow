// Configure the API before importing modules that validate the environment.
export function configureRuntime(context) {
  if (context.deploy?.context !== "production" || !context.deploy.published) return false;
  const origin = process.env.BETTER_AUTH_URL;
  if (!origin?.startsWith("https://") || new URL(origin).origin !== origin) {
    throw Error("A canonical HTTPS origin is required.");
  }
  Object.assign(process.env, {
    TASKFLOW_RUNTIME: "netlify",
    DEMO_MODE: "false",
    CORS_ORIGINS: origin,
    TRUST_PROXY: "1",
    PORT: "4000",
  });
  return true;
}

import { spawnSync } from "node:child_process";

const testEnv = {
  ...process.env,
  PLAYWRIGHT_TEST: "true",
  PLAYWRIGHT_SERVER_MODE: "prod",
  PLAYWRIGHT_PORT: process.env.PLAYWRIGHT_PORT ?? "3100",
};

const restoreEnv = { ...process.env };
delete restoreEnv.PLAYWRIGHT_TEST;
delete restoreEnv.PLAYWRIGHT_SERVER_MODE;

function run(command: string, args: string[], env: NodeJS.ProcessEnv) {
  const isWindows = process.platform === "win32";
  const result = spawnSync(isWindows ? "cmd.exe" : command, isWindows ? ["/d", "/s", "/c", command, ...args] : args, {
    env,
    shell: false,
    stdio: "inherit",
  });

  if (result.error) {
    console.error(result.error);
  }
  return result.status ?? 1;
}

let status = run("npm", ["run", "build"], testEnv);
if (status === 0) {
  status = run("npx", ["playwright", "test", ...process.argv.slice(2)], testEnv);
}

if (process.env.PLAYWRIGHT_KEEP_TEST_BUILD !== "1") {
  console.log("\nRestoring standard production build...");
  const restoreStatus = run("npm", ["run", "build"], restoreEnv);
  if (status === 0) status = restoreStatus;
}

process.exit(status);

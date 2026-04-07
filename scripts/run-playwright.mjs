import { spawn } from "node:child_process";

const args = process.argv.slice(2);
const env = { ...process.env };

// Avoid warning spam when parent process sets both FORCE_COLOR and NO_COLOR.
delete env.NO_COLOR;

const command = process.platform === "win32" ? "npx.cmd" : "npx";
const child = spawn(command, ["playwright", ...args], {
  env,
  stdio: "inherit",
});

child.on("exit", (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }

  process.exit(code ?? 1);
});

child.on("error", (error) => {
  console.error(error);
  process.exit(1);
});

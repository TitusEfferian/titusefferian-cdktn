// Plans or deploys the stacks, and writes the result as Markdown for the pull request comment.
// Usage: npx tsx ci/infra.ts plan|deploy
import { execFileSync, spawn } from "node:child_process";
import { readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  appliedChanges,
  deployReport,
  errorExcerpt,
  isLive,
  planReport,
  summarizeChanges,
  type DeployResult,
  type PlanResult,
  type Run,
  type TerraformPlan,
} from "./report";

// `cdktn synth` writes one folder per stack here, named after the stack.
const STACKS_FOLDER = "cdktf.out/stacks";

interface Outcome {
  ok: boolean;
  markdown: string;
}

async function main(command: string | undefined): Promise<void> {
  // Read before anything runs, so a missing variable can't get in the way after a deploy.
  const resultFile = join(env("RUNNER_TEMP"), "result.md");
  const run: Run = { commit: env("COMMIT"), url: runUrl() };

  let outcome: Outcome;
  if (command === "plan") outcome = await plan(run);
  else if (command === "deploy") outcome = await deploy(run);
  else throw new Error("Usage: npx tsx ci/infra.ts plan|deploy");

  writeFileSync(resultFile, outcome.markdown);
  if (!outcome.ok) process.exitCode = 1;
}

/** Plans the stacks one at a time. A stack that fails doesn't stop the others. */
async function plan(run: Run): Promise<Outcome> {
  const results: PlanResult[] = [];
  for (const stack of stackNames()) {
    results.push(await planStack(stack));
  }
  return {
    ok: results.every((result) => result.status === "planned"),
    markdown: planReport(run, results),
  };
}

async function planStack(stack: string): Promise<PlanResult> {
  const { ok, log } = await cdktn(`diff "${stack}" --skip-synth`);
  if (ok) {
    try {
      const text = terraformShow(stack, "-no-color");
      const json: TerraformPlan = JSON.parse(terraformShow(stack, "-json"));
      return { status: "planned", stack, changes: summarizeChanges(json), plan: text };
    } catch {
      // Don't print the error: it can contain the JSON, which has secrets in plain text.
      console.error(`Could not read the plan of ${stack}.`);
    }
  }
  return { status: "failed", stack, error: errorExcerpt(log) };
}

/** Deploys all live stacks. cdktn does them at the same time. */
async function deploy(run: Run): Promise<Outcome> {
  // Without the quotes, the shell would look for files with such a name.
  const { ok, log } = await cdktn('deploy "live-*" --auto-approve');

  const results = stackNames()
    .filter(isLive)
    .map((stack): DeployResult => {
      const changes = appliedChanges(log, stack);
      if (changes) return { status: "deployed", stack, changes };
      if (ok) return { status: "deployed", stack, changes: "See the run" };
      return { status: "unfinished", stack };
    });
  return { ok, markdown: deployReport(run, results, ok ? undefined : errorExcerpt(log)) };
}

/** Runs cdktn. Its output shows up in the job log right away, and is also returned. */
function cdktn(args: string): Promise<{ ok: boolean; log: string }> {
  return new Promise((resolve, reject) => {
    // `2>&1` merges the error output into the normal output. cdktn prints Terraform's error to one
    // and its own to the other, and read separately, they could arrive in the wrong order.
    const child = spawn(`npx cdktn ${args} 2>&1`, {
      shell: true,
      stdio: ["inherit", "pipe", "inherit"],
    });

    let log = "";
    child.stdout.setEncoding("utf8"); // Keeps characters whole that are split between two chunks.
    child.stdout.on("data", (chunk: string) => {
      process.stdout.write(chunk);
      log += chunk;
    });
    child.on("error", reject);
    child.on("close", (exitCode) => resolve({ ok: exitCode === 0, log }));
  });
}

/**
 * Reads the plan that `cdktn diff` saved in the stack's folder.
 *
 * `-json` shows secrets in plain text. Never save or print that output.
 */
function terraformShow(stack: string, format: "-no-color" | "-json"): string {
  return execFileSync("terraform", [`-chdir=${STACKS_FOLDER}/${stack}`, "show", format, "plan"], {
    encoding: "utf8",
    maxBuffer: Infinity, // Otherwise Node stops a command that prints more than 1 MiB.
    stdio: ["ignore", "pipe", "inherit"],
  });
}

function stackNames(): string[] {
  return readdirSync(STACKS_FOLDER).sort();
}

/** The link to this run on GitHub. */
function runUrl(): string {
  const repo = `${env("GITHUB_SERVER_URL")}/${env("GITHUB_REPOSITORY")}`;
  return `${repo}/actions/runs/${env("GITHUB_RUN_ID")}/attempts/${env("GITHUB_RUN_ATTEMPT")}`;
}

/** Reads an environment variable that GitHub or the workflow sets. */
function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`The environment variable ${name} is not set.`);
  return value;
}

main(process.argv[2]).catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1; // Not process.exit(1): that can cut off output that is still being written.
});

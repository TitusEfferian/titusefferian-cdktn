import { execSync, spawn } from "node:child_process";
import { readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";
import {
  appliedChanges,
  deployReport,
  describeChanges,
  errorExcerpt,
  failedResources,
  isDeployedByCi,
  isPrivate,
  planReport,
  safeLine,
  summarizeChanges,
  type DeployResult,
  type PlanResult,
  type Run,
  type TerraformPlan,
} from "./report";

const STACKS_FOLDER = "cdktf.out/stacks";

interface Outcome {
  ok: boolean;
  markdown: string;
}

function cdktn(args: string): Promise<{ ok: boolean; log: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(`npx cdktn ${args} 2>&1`, {
      shell: true,
      stdio: ["inherit", "pipe", "inherit"],
    });

    let log = "";
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => (log += chunk));
    createInterface({ input: child.stdout }).on("line", (line) => {
      const safe = safeLine(line);
      if (safe) console.log(safe);
    });
    child.on("error", reject);
    child.on("close", (exitCode) => resolve({ ok: exitCode === 0, log }));
  });
}

function terraformShow(stack: string, format: "-no-color" | "-json"): string {
  return execSync(`terraform -chdir="${STACKS_FOLDER}/${stack}" show ${format} plan`, {
    encoding: "utf8",
    maxBuffer: Infinity,
    stdio: ["ignore", "pipe", "ignore"], // Its errors can contain values too.
  });
}

function stackNames(): string[] {
  return readdirSync(STACKS_FOLDER).sort();
}

function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`The environment variable ${name} is not set.`);
  return value;
}

function runUrl(): string {
  const repo = `${env("GITHUB_SERVER_URL")}/${env("GITHUB_REPOSITORY")}`;
  return `${repo}/actions/runs/${env("GITHUB_RUN_ID")}/attempts/${env("GITHUB_RUN_ATTEMPT")}`;
}

function publicError(stacks: string[], log: string): string {
  return stacks.some(isPrivate) ? failedResources(log) : errorExcerpt(log);
}

async function planStack(stack: string): Promise<PlanResult> {
  const { ok, log } = await cdktn(`diff "${stack}" --skip-synth`);
  if (ok) {
    try {
      const json: TerraformPlan = JSON.parse(terraformShow(stack, "-json"));
      const text = isPrivate(stack) ? describeChanges(json) : terraformShow(stack, "-no-color");
      return { status: "planned", stack, changes: summarizeChanges(json), plan: text };
    } catch {
      console.error(`Could not read the plan of ${stack}.`);
    }
  }
  return { status: "failed", stack, error: publicError([stack], log) };
}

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

async function deploy(run: Run): Promise<Outcome> {
  const { ok, log } = await cdktn(
    run.pipeline === "Vercel"
      ? "deploy vercel --auto-approve"
      : 'deploy "live-*" budget eks argocd nginx nifi --auto-approve',
  );

  const stacks = stackNames().filter(isDeployedByCi);
  const results = stacks.map((stack): DeployResult => {
    const changes = appliedChanges(log, stack);
    if (changes) return { status: "deployed", stack, changes };
    if (ok) return { status: "deployed", stack, changes: "See the run" };
    return { status: "unfinished", stack };
  });
  // All stacks share one log, so an error can't be tied to one of them for sure.
  const error = ok ? undefined : publicError(stacks, log);
  return { ok, markdown: deployReport(run, results, error) };
}

async function main(command: string | undefined, pipeline: string | undefined): Promise<void> {
  const usage = "Usage: npx tsx ci/infra.ts plan|deploy [vercel]";
  if (pipeline !== undefined && pipeline !== "vercel") throw new Error(usage);

  const resultFile = join(env("RUNNER_TEMP"), "result.md");
  const run: Run = { commit: env("COMMIT"), url: runUrl() };
  if (pipeline) run.pipeline = "Vercel";

  let outcome: Outcome;
  if (command === "plan") outcome = await plan(run);
  else if (command === "deploy") outcome = await deploy(run);
  else throw new Error(usage);

  writeFileSync(resultFile, outcome.markdown);
  if (!outcome.ok) process.exitCode = 1;
}

main(process.argv[2], process.argv[3]).catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});

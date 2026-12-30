import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

interface PullRequest {
  number: number;
  merged_at: string | null;
  merge_commit_sha: string | null;
}

interface Comment {
  html_url: string;
}

function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`The environment variable ${name} is not set.`);
  return value;
}

async function callGitHub<T>(method: string, path: string, body?: object): Promise<T> {
  const url = `${env("GITHUB_API_URL")}/repos/${env("GITHUB_REPOSITORY")}/${path}`;
  const response = await fetch(url, {
    method,
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${env("GH_TOKEN")}`,
      "Content-Type": "application/json",
      "X-GitHub-Api-Version": "2022-11-28",
    },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    throw new Error(`${method} ${url} failed: ${response.status} ${await response.text()}`);
  }
  return (await response.json()) as T;
}

function runUrl(): string {
  const repo = `${env("GITHUB_SERVER_URL")}/${env("GITHUB_REPOSITORY")}`;
  return `${repo}/actions/runs/${env("GITHUB_RUN_ID")}/attempts/${env("GITHUB_RUN_ATTEMPT")}`;
}

async function checkMerged(): Promise<void> {
  const sha = env("GITHUB_SHA");
  const pulls = await callGitHub<PullRequest[]>("GET", `commits/${sha}/pulls`);
  const merged = pulls.find((pull) => pull.merged_at && pull.merge_commit_sha === sha);
  if (!merged) throw new Error(`Commit ${sha} didn't come from a merged pull request.`);
  appendFileSync(env("GITHUB_OUTPUT"), `pr=${merged.number}\n`);
}

function readResult(): string {
  const file = join(env("RUNNER_TEMP"), "result", "result.md");
  if (existsSync(file)) return readFileSync(file, "utf8");

  const kind = env("KIND");
  const title =
    env("RESULT") === "success"
      ? `⚠️ The ${kind} run worked, but its result got lost`
      : `❌ The ${kind} run failed`;
  return `### ${title}\n\nCommit ${env("COMMIT")} · [See the run](${runUrl()}) for the details.\n`;
}

async function comment(): Promise<void> {
  const path = `issues/${env("PR")}/comments`;
  const { html_url } = await callGitHub<Comment>("POST", path, { body: readResult() });
  // The URL is from GitHub's reply. A line break in it could start a workflow command in the log.
  console.log(new URL(html_url).href.replace(/[\r\n]/g, ""));
}

async function main(command: string | undefined): Promise<void> {
  if (command === "check-merged") await checkMerged();
  else if (command === "comment") await comment();
  else throw new Error("Usage: node ci/pull-request.ts check-merged|comment");
}

main(process.argv[2]).catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});

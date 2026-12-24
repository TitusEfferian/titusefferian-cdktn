import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

interface PullRequest {
  number: number;
  merged_at: string | null;
  merge_commit_sha: string | null;
}

interface Comment {
  id: number;
  html_url: string;
  user: { login: string } | null;
  body: string;
}

async function main(command: string | undefined): Promise<void> {
  if (command === "check-merged") await checkMerged();
  else if (command === "comment") await comment();
  else throw new Error("Usage: node ci/pull-request.ts check-merged|comment");
}

async function checkMerged(): Promise<void> {
  const sha = env("GITHUB_SHA");
  const pulls = await callGitHub<PullRequest[]>("GET", `commits/${sha}/pulls`);
  const merged = pulls.find((pull) => pull.merged_at && pull.merge_commit_sha === sha);
  if (!merged) throw new Error(`Commit ${sha} didn't come from a merged pull request.`);
  appendFileSync(env("GITHUB_OUTPUT"), `pr=${merged.number}\n`);
}

async function comment(): Promise<void> {
  const marker = `<!-- infra-${env("KIND")} -->`;
  const body = `${marker}\n${readResult()}`;

  const existing = await findComment(marker);
  const saved = existing
    ? await callGitHub<Comment>("PATCH", `issues/comments/${existing.id}`, { body })
    : await callGitHub<Comment>("POST", `issues/${env("PR")}/comments`, { body });
  console.log(saved.html_url);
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

async function findComment(marker: string): Promise<Comment | undefined> {
  for (let page = 1; ; page++) {
    const path = `issues/${env("PR")}/comments?per_page=100&page=${page}`;
    const comments = await callGitHub<Comment[]>("GET", path);
    if (comments.length === 0) return undefined;

    const found = comments.find(
      ({ user, body }) => user?.login === "github-actions[bot]" && body.startsWith(marker),
    );
    if (found) return found;
  }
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

function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`The environment variable ${name} is not set.`);
  return value;
}

main(process.argv[2]).catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});

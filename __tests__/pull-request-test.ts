// Runs the real ci/pull-request.ts against a small fake of GitHub's API on this machine.
import { execFile } from "node:child_process";
import { once } from "node:events";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

const SCRIPT = join(__dirname, "..", "ci", "pull-request.ts");

jest.setTimeout(60_000); // Each test starts Node, which can take seconds on a busy machine.

interface FakeComment {
  id: number;
  user: { login: string };
  body: string;
}

const COMMENT_URL = "https://github.com/owner/repo/pull/7#issuecomment-1";

// What the fake GitHub knows, and what the script saved there.
let pulls: object[];
let comments: FakeComment[];
let saved: { request: string; body: string }[];
let statusForSaving: number;
let urlOfSaved: string;

const server = createServer(async (request, response) => {
  let body = "";
  for await (const chunk of request) body += chunk;
  const { pathname } = new URL(request.url ?? "", "http://localhost");
  const route = `${request.method} ${pathname.replace("/repos/owner/repo/", "")}`;
  const { authorization, "x-github-api-version": version } = request.headers;

  const reply = (status: number, json: unknown) =>
    response.writeHead(status).end(JSON.stringify(json));

  if (authorization !== "Bearer test-token" || version !== "2022-11-28") {
    reply(400, {});
  } else if (route === "GET commits/abc/pulls") {
    reply(200, pulls);
  } else if (route === "GET issues/7/comments") {
    reply(200, comments);
  } else {
    saved.push({ request: route, body: JSON.parse(body).body });
    reply(statusForSaving, { html_url: urlOfSaved });
  }
});

let folder: string;
let outputFile: string;

beforeAll(async () => {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
});
afterAll(() => {
  server.close();
});
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "pull-request-test-"));
  outputFile = join(folder, "output.txt");
  pulls = [];
  comments = [];
  saved = [];
  statusForSaving = 200;
  urlOfSaved = COMMENT_URL;
});
afterEach(() => {
  rmSync(folder, { recursive: true, force: true });
});

function runScript(command: string, extraEnv: Record<string, string> = {}) {
  const env = {
    ...process.env,
    GITHUB_API_URL: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    GITHUB_SERVER_URL: "https://github.com",
    GITHUB_REPOSITORY: "owner/repo",
    GITHUB_RUN_ID: "1",
    GITHUB_RUN_ATTEMPT: "2",
    GITHUB_SHA: "abc",
    GITHUB_OUTPUT: outputFile,
    RUNNER_TEMP: folder,
    GH_TOKEN: "test-token",
    PR: "7",
    COMMIT: "abc",
    KIND: "plan",
    RESULT: "success",
    ...extraEnv,
  };
  return new Promise<{ exitCode: unknown; stdout: string; stderr: string }>((resolve) => {
    execFile(process.execPath, [SCRIPT, command], { env }, (error, stdout, stderr) =>
      resolve({ exitCode: error ? error.code : 0, stdout, stderr }),
    );
  });
}

describe("check-merged", () => {
  const merged = { number: 5, merged_at: "2026-12-23T12:00:00Z", merge_commit_sha: "abc" };

  it("passes on the number of the PR that was merged as this commit", async () => {
    const open = { ...merged, number: 3, merged_at: null };
    const mergedElsewhere = { ...merged, number: 4, merge_commit_sha: "def" };
    pulls = [open, mergedElsewhere, merged];

    expect(await runScript("check-merged")).toMatchObject({ exitCode: 0 });
    expect(readFileSync(outputFile, "utf8")).toBe("pr=5\n");
  });

  it("refuses a commit that was pushed directly", async () => {
    const { exitCode, stderr } = await runScript("check-merged");
    expect(exitCode).toBe(1);
    expect(stderr).toContain("Commit abc didn't come from a merged pull request.");
    expect(existsSync(outputFile)).toBe(false);
  });
});

describe("comment", () => {
  const writeResult = () => {
    mkdirSync(join(folder, "result"));
    writeFileSync(join(folder, "result", "result.md"), "### ✅ Terraform plan\n");
  };

  it("posts a new comment and leaves the bot's earlier one alone", async () => {
    writeResult();
    comments = [
      { id: 1, user: { login: "github-actions[bot]" }, body: "<!-- infra-plan -->\nold" },
    ];

    const { exitCode, stdout } = await runScript("comment");
    expect(exitCode).toBe(0);
    expect(stdout).toBe(`${COMMENT_URL}\n`);
    expect(saved).toEqual([
      { request: "POST issues/7/comments", body: "### ✅ Terraform plan\n" },
    ]);
  });

  it.each([
    ["deploy", "failure", "❌ The deploy run failed"],
    ["deploy", "success", "⚠️ The deploy run worked, but its result got lost"],
    ["Vercel plan", "failure", "❌ The Vercel plan run failed"],
  ])("explains a missing %s result after a %s", async (KIND, RESULT, title) => {
    await runScript("comment", { KIND, RESULT });
    expect(saved[0].body).toBe(`### ${title}

Commit abc · [See the run](https://github.com/owner/repo/actions/runs/1/attempts/2) for the details.
`);
  });

  it("prints the comment's URL on one line, even if GitHub's reply has a line break", async () => {
    writeResult();
    urlOfSaved = `${COMMENT_URL}\n::error::forged`;

    const { exitCode, stdout } = await runScript("comment");
    expect(exitCode).toBe(0);
    expect(stdout).toBe(`${COMMENT_URL}::error::forged\n`);
    expect(stdout.split("\n").filter((line) => line.startsWith("::"))).toEqual([]);
  });

  it("fails if GitHub refuses the comment", async () => {
    writeResult();
    statusForSaving = 403;
    const { exitCode, stderr } = await runScript("comment");
    expect(exitCode).toBe(1);
    expect(stderr).toContain("failed: 403");
  });
});

// Runs the real ci/infra.ts in a temporary folder, with a fake cdktn. Nothing here reaches AWS.
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const TSX = require.resolve("tsx/cli");
const INFRA = join(__dirname, "..", "ci", "infra.ts");

jest.setTimeout(60_000); // Each test starts tsx and npx, which can take seconds.

let folder: string;
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "infra-test-"));
});
afterEach(() => {
  // Windows can hold on to the files for a moment.
  rmSync(folder, { recursive: true, force: true, maxRetries: 5 });
});

/** Puts a fake cdktn where npx looks first. It notes its arguments, then runs the given code. */
function fakeCdktn(code: string): void {
  const bin = join(folder, "node_modules", ".bin");
  const script = join(bin, "cdktn");
  mkdirSync(bin, { recursive: true });
  writeFileSync(
    script,
    `#!/usr/bin/env node
require("node:fs").appendFileSync("calls.txt", process.argv.slice(2).join(" ") + "\\n");
${code}`,
    { mode: 0o755 },
  );
  writeFileSync(`${script}.cmd`, `@node "${script}" %*\r\n`); // What Windows runs instead.
}

function runInfra(command: string, stacks: string[]) {
  for (const stack of stacks) {
    mkdirSync(join(folder, "cdktf.out", "stacks", stack), { recursive: true });
  }
  const { status, stdout } = spawnSync(process.execPath, [TSX, INFRA, command], {
    cwd: folder,
    encoding: "utf8",
    env: {
      ...process.env,
      RUNNER_TEMP: folder,
      COMMIT: "bac7c1ecd9dc42565e3de6216b460c2c6ac4955a",
      GITHUB_SERVER_URL: "https://github.com",
      GITHUB_REPOSITORY: "TitusEfferian/titusefferian-cdktn",
      GITHUB_RUN_ID: "51335522746",
      GITHUB_RUN_ATTEMPT: "1",
    },
  });
  return {
    exitCode: status,
    stdout,
    calls: readFileSync(join(folder, "calls.txt"), "utf8"),
    result: readFileSync(join(folder, "result.md"), "utf8"),
  };
}

const commitLine =
  "Commit bac7c1ecd9dc42565e3de6216b460c2c6ac4955a · " +
  "[See the run](https://github.com/TitusEfferian/titusefferian-cdktn/actions/runs/51335522746/attempts/1)";

describe("deploy", () => {
  it("deploys the live stacks and writes the same comment as on PR #5", () => {
    // sh would replace an unquoted live-* with this file's name.
    writeFileSync(join(folder, "live-file"), "");
    const log = `
live-account  aws_ebs_encryption_by_default.ebs-encryption: Destroying... [id=ap-northeast-1]
live-account  aws_sqs_queue.hello-world (hello-world): Creating...
live-account  aws_ebs_encryption_by_default.ebs-encryption: Destruction complete after 1s
live-account  Apply complete! Resources: 1 added, 0 changed, 1 destroyed.
No outputs found.
`;
    fakeCdktn(`process.stdout.write(${JSON.stringify(log)});`);

    const { exitCode, stdout, calls, result } = runInfra("deploy", ["backbone", "live-account"]);

    expect(calls).toBe("deploy live-* --auto-approve\n");
    expect(exitCode).toBe(0);
    expect(stdout).toContain(log);
    expect(result).toBe(`### ✅ Deployed

${commitLine}

| Stack | Result | Changes |
| --- | --- | --- |
| \`live-account\` | ✅ Deployed | 1 added, 0 changed, 1 destroyed |
`);
  });

  it("reports what failed, and exits with 1", () => {
    // Like the real cdktn: Terraform's error goes to stdout, and cdktn's own to stderr.
    fakeCdktn(`
console.log("live-a  Apply complete! Resources: 1 added, 0 changed, 0 destroyed.");
console.log("live-b  Error: creating the queue: AccessDenied");
console.log("  with aws_sqs_queue.hello-world,");
console.error("Invoking Terraform CLI failed with exit code 1");
console.log("cdktn-cli: 0.25.3");
process.exitCode = 1;
`);

    const { exitCode, stdout, result } = runInfra("deploy", ["live-a", "live-b"]);

    expect(exitCode).toBe(1);
    expect(stdout).toContain("Invoking Terraform CLI failed with exit code 1\ncdktn-cli: 0.25.3\n");
    expect(result).toBe(`### ❌ Deploy failed

${commitLine}

| Stack | Result | Changes |
| --- | --- | --- |
| \`live-a\` | ✅ Deployed | 1 added, 0 changed, 0 destroyed |
| \`live-b\` | ❌ Not finished | — |

Anything changed before the error stays changed.

<details open><summary>Error</summary>

\`\`\`
live-b  Error: creating the queue: AccessDenied
  with aws_sqs_queue.hello-world,

\`\`\`

</details>
`);
  });
});

describe("plan", () => {
  it("still plans the other stacks after one failed, and exits with 1", () => {
    fakeCdktn(`
console.log(process.argv[3] + "  Error: no access");
process.exitCode = 1;
`);

    const { exitCode, calls, result } = runInfra("plan", ["live-account", "backbone"]);

    expect(calls).toBe("diff backbone --skip-synth\ndiff live-account --skip-synth\n");
    expect(exitCode).toBe(1);
    expect(result).toContain(`### ❌ Terraform plan failed

${commitLine}

| Stack | Result | Changes | Deployed |
| --- | --- | --- | --- |
| \`backbone\` | ❌ Plan failed | — | by hand |
| \`live-account\` | ❌ Plan failed | — | CI on merge |
`);
    expect(result).toContain("\nbackbone  Error: no access\n");
    expect(result).toContain("\nlive-account  Error: no access\n");
  });
});

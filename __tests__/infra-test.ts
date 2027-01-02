// Runs the real ci/infra.ts in a temporary folder, with a fake cdktn. Nothing here reaches AWS.
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";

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

/** Puts a fake command where npx and the shell look first. */
function fakeCommand(name: string, code: string): void {
  const bin = join(folder, "node_modules", ".bin");
  const script = join(bin, name);
  mkdirSync(bin, { recursive: true });
  writeFileSync(script, `#!/usr/bin/env node\n${code}`, { mode: 0o755 });
  writeFileSync(`${script}.cmd`, `@node "${script}" %*\r\n`); // What Windows runs instead.
}

/** A cdktn that notes its arguments, then runs the given code. */
function fakeCdktn(code: string): void {
  const note = `require("node:fs").appendFileSync("calls.txt", process.argv.slice(2).join(" ") + "\\n");`;
  fakeCommand("cdktn", `${note}\n${code}`);
}

function runInfra(command: string, stacks: string[], ...pipeline: string[]) {
  for (const stack of stacks) {
    mkdirSync(join(folder, "cdktf.out", "stacks", stack), { recursive: true });
  }
  const path = Object.keys(process.env).find((name) => name.toUpperCase() === "PATH") ?? "PATH";
  const { status, stdout, stderr } = spawnSync(process.execPath, [TSX, INFRA, command, ...pipeline], {
    cwd: folder,
    encoding: "utf8",
    env: {
      ...process.env,
      [path]: join(folder, "node_modules", ".bin") + delimiter + process.env[path],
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
    stderr,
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

    expect(calls).toBe("deploy live-* budget eks argocd nginx nifi --auto-approve\n");
    expect(exitCode).toBe(0);
    // The IDs and other lines are left out.
    expect(stdout).toBe(`live-account  aws_ebs_encryption_by_default.ebs-encryption: Destroying...
live-account  aws_sqs_queue.hello-world (hello-world): Creating...
live-account  aws_ebs_encryption_by_default.ebs-encryption: Destruction complete after 1s
live-account  Apply complete! Resources: 1 added, 0 changed, 1 destroyed.
`);
    expect(result).toBe(`### ✅ Deployed

${commitLine}

| Stack | Result | Changes |
| --- | --- | --- |
| \`live-account\` | ✅ Deployed | 1 added, 0 changed, 1 destroyed |
`);
  });

  it("deploys eks too, and keeps its counts apart from the other stacks'", () => {
    fakeCdktn(`
console.log("live-dns  Apply complete! Resources: 0 added, 0 changed, 0 destroyed.");
console.log("eks  module.eks.aws_eks_cluster.this[0]: Destroying... [id=playground]");
console.log("eks  Apply complete! Resources: 0 added, 0 changed, 26 destroyed.");
`);

    const { stdout, result } = runInfra("deploy", ["backbone", "eks", "live-dns"]);

    expect(stdout).toContain("eks  module.eks.aws_eks_cluster.this[0]: Destroying...\n");
    expect(result).toContain(`
| --- | --- | --- |
| \`eks\` | ✅ Deployed | 0 added, 0 changed, 26 destroyed |
| \`live-dns\` | ✅ Deployed | 0 added, 0 changed, 0 destroyed |
`);
  });

  it("deploys nginx too: shows its progress without IDs, and keeps its counts apart", () => {
    fakeCdktn(`
console.log("eks  Apply complete! Resources: 4 added, 0 changed, 0 destroyed.");
console.log("nginx  kubernetes_manifest.ingress (ingress): Creating...");
console.log("kubernetes_manifest.ingress (ingress): Still creating... [00m10s elapsed]");
console.log("kubernetes_manifest.ingress (ingress): Creation complete after 2m1s [id=nginx/nginx]");
console.log("Apply complete! Resources: 9 added, 0 changed, 0 destroyed.");
`);

    const { stdout, result } = runInfra("deploy", ["backbone", "eks", "nginx"]);

    expect(stdout).toBe(`eks  Apply complete! Resources: 4 added, 0 changed, 0 destroyed.
nginx  kubernetes_manifest.ingress (ingress): Creating...
kubernetes_manifest.ingress (ingress): Still creating...
kubernetes_manifest.ingress (ingress): Creation complete after 2m1s
Apply complete! Resources: 9 added, 0 changed, 0 destroyed.
`);
    expect(result).toContain(`
| --- | --- | --- |
| \`eks\` | ✅ Deployed | 4 added, 0 changed, 0 destroyed |
| \`nginx\` | ✅ Deployed | 9 added, 0 changed, 0 destroyed |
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
    expect(stdout).toBe("live-a  Apply complete! Resources: 1 added, 0 changed, 0 destroyed.\n");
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

describe("the Vercel pipeline", () => {
  it("deploys only the Vercel stack, and says so in the title", () => {
    fakeCdktn(`
console.log("vercel  vercel_project.site (site): Importing... [id=team_1/prj_1]");
console.log("vercel  vercel_project.site (site): Import complete [id=team_1/prj_1]");
console.log("vercel  Apply complete! Resources: 4 imported, 0 added, 0 changed, 0 destroyed.");
`);

    const { exitCode, stdout, calls, result } = runInfra("deploy", ["vercel"], "vercel");

    expect(calls).toBe("deploy vercel --auto-approve\n");
    expect(exitCode).toBe(0);
    expect(stdout).toBe(`vercel  vercel_project.site (site): Importing...
vercel  vercel_project.site (site): Import complete
vercel  Apply complete! Resources: 4 imported, 0 added, 0 changed, 0 destroyed.
`);
    expect(result).toBe(`### ✅ Vercel: Deployed

${commitLine}

| Stack | Result | Changes |
| --- | --- | --- |
| \`vercel\` | ✅ Deployed | 4 imported, 0 added, 0 changed, 0 destroyed |
`);
  });

  // The owner has to read this plan before merging, so it isn't private.
  it("shows the whole plan, and says in the title that it's for Vercel", () => {
    const change = { actions: ["no-op"], importing: { id: "team_1/prj_1" } };
    const plan = { resource_changes: [{ mode: "managed", change }] };
    fakeCdktn("");
    fakeCommand(
      "terraform",
      `console.log(process.argv[4] === "-json" ? ${JSON.stringify(JSON.stringify(plan))} : "The whole plan");`,
    );

    const { exitCode, calls, result } = runInfra("plan", ["vercel"], "vercel");

    expect(calls).toBe("diff vercel --skip-synth\n");
    expect(exitCode).toBe(0);
    expect(result).toContain(`### ✅ Vercel: Terraform plan

${commitLine}

| Stack | Result | Changes | Deployed |
| --- | --- | --- | --- |
| \`vercel\` | ✅ Planned | 1 to import | CI on merge |
`);
    expect(result).toContain("\nThe whole plan\n");
  });

  it("refuses an unknown pipeline, instead of deploying the AWS stacks", () => {
    writeFileSync(join(folder, "calls.txt"), "");
    writeFileSync(join(folder, "result.md"), "");
    fakeCdktn("");

    const { exitCode, stderr, calls } = runInfra("deploy", ["vercel"], "vercle");

    expect(exitCode).toBe(1);
    expect(stderr).toContain("Usage: npx tsx ci/infra.ts plan|deploy [vercel]");
    expect(calls).toBe("");
  });
});

describe("live-amplify, whose values can be sensitive", () => {
  const SECRET = "s3cr3t-m4rk3r";
  // Some lines look like the ones that may be shown.
  const template = `
      + template_body = <<-EOT
            ClientSecret: ${SECRET}
            Plan: ${SECRET}
            No changes. ${SECRET}
            Apply complete! Resources: ${SECRET}
            Apply complete! Resources: 1 ${SECRET}, 0 added, 0 changed, 0 destroyed.
            aws_s3_bucket.files: Importing... ${SECRET}
            ${SECRET} aws_s3_bucket.files: Importing...
aws_s3_bucket.files: ${SECRET}
Error: ${SECRET}
        EOT
      + environment { variables = { KEY = "${SECRET}" } }
Changes to Outputs:
  + output = "${SECRET}"`;
  const error = `${template}
live-amplify  Error: updating the stack: ${SECRET}
  with aws_cloudformation_stack.backend (backend),
  on cdk.tf.json line 1, in resource.aws_cloudformation_stack.backend:
  ${SECRET}`;
  const print = (text: string) =>
    `console.log(${JSON.stringify(text)}); console.error(${JSON.stringify(SECRET)});`;

  function expectNoSecret(...outputs: string[]): void {
    for (const output of outputs) expect(output).not.toContain(SECRET);
  }

  it("shows only names in the plan, and still the whole plan of other stacks", () => {
    const before = { name: "backend", template_body: SECRET, force_destroy: false };
    const change = { actions: ["no-op"], importing: { id: SECRET }, before, after: before };
    const plan = {
      output_changes: { output: { actions: ["create"], after: SECRET } },
      resource_changes: [
        { address: "aws_cloudformation_stack.backend", mode: "managed", change },
        {
          address: "aws_s3_bucket.files",
          mode: "managed",
          change: { ...change, actions: ["update"], after: { ...before, force_destroy: true } },
        },
      ],
    };
    fakeCdktn(print(`${template}\nPlan: 2 to import, 0 to add, 1 to change, 0 to destroy.`));
    fakeCommand(
      "terraform",
      `const [folder, , format] = process.argv.slice(2);
console.error(${JSON.stringify(SECRET)});
if (format === "-json") console.log(${JSON.stringify(JSON.stringify(plan))});
else console.log(folder.endsWith("live-amplify") ? ${JSON.stringify(template)} : "The whole plan");`,
    );

    const { exitCode, stdout, stderr, result } = runInfra("plan", ["live-amplify", "live-dns"]);

    expect(exitCode).toBe(0);
    expectNoSecret(stdout, stderr, result);
    expect(stdout).toBe("Plan: 2 to import, 0 to add, 1 to change, 0 to destroy.\n".repeat(2));
    expect(result).toContain("| `live-amplify` | ✅ Planned | 2 to import, 1 to change |");
    expect(result).toContain(`
\`\`\`
Only names are shown, because the values can be sensitive.

aws_cloudformation_stack.backend: import
aws_s3_bucket.files: import and update force_destroy
\`\`\`
`);
    expect(result).toContain("\nThe whole plan\n");
  });

  it.each(["plan", "deploy"])("names only the resource when the %s fails", (command) => {
    fakeCdktn(`${print(error)} process.exitCode = 1;`);

    const { exitCode, stdout, stderr, result } = runInfra(command, ["live-amplify"]);

    expect(exitCode).toBe(1);
    expectNoSecret(stdout, stderr, result);
    expect(stdout).toBe("");
    expect(result).toContain(`
\`\`\`
The error text is left out, because it can be sensitive.
aws_cloudformation_stack.backend
\`\`\`
`);
  });

  it("shows no text when terraform can't show the plan", () => {
    fakeCdktn(print(template));
    fakeCommand("terraform", `${print(template)} process.exitCode = 1;`);

    const { exitCode, stdout, stderr, result } = runInfra("plan", ["live-amplify"]);

    expect(exitCode).toBe(1);
    expectNoSecret(stdout, stderr, result);
    expect(result).toContain("| `live-amplify` | ❌ Plan failed |");
  });

  it("shows no values while it deploys", () => {
    fakeCdktn(
      print(`live-amplify  aws_s3_bucket.files (files): Importing... [id=${SECRET}]
aws_s3_bucket.files (files): Import complete [id=${SECRET}]
aws_s3_bucket.files (files): Modifying... [id=${SECRET}]
aws_s3_bucket.files (files): Still modifying... [id=${SECRET}, 00m10s elapsed]
aws_s3_bucket.files (files): Modifications complete after 11s [id=${SECRET}]
${template}
Apply complete! Resources: 1 imported, 0 added, 1 changed, 0 destroyed.
Outputs:
output = "${SECRET}"`),
    );

    const { exitCode, stdout, stderr, result } = runInfra("deploy", ["live-amplify"]);

    expect(exitCode).toBe(0);
    expectNoSecret(stdout, stderr, result);
    expect(stdout).toBe(`live-amplify  aws_s3_bucket.files (files): Importing...
aws_s3_bucket.files (files): Import complete
aws_s3_bucket.files (files): Modifying...
aws_s3_bucket.files (files): Still modifying...
aws_s3_bucket.files (files): Modifications complete after 11s
Apply complete! Resources: 1 imported, 0 added, 1 changed, 0 destroyed.
`);
    expect(result).toContain("✅ Deployed | 1 imported, 0 added, 1 changed, 0 destroyed |");
  });
});

import {
  appliedChanges,
  errorExcerpt,
  failedResources,
  isDeployedByCi,
  planReport,
  safeLine,
  summarizeChanges,
  type PlanResult,
  type TerraformPlan,
} from "../ci/report";

describe("summarizeChanges", () => {
  const resource = (...actions: string[]) => ({ mode: "managed" as const, change: { actions } });
  const imported = (...actions: string[]) => ({
    mode: "managed" as const,
    change: { actions, importing: { id: "queue" } },
  });

  it.each<[string, TerraformPlan["resource_changes"], string]>([
    ["add", [resource("create")], "1 to add"],
    ["change", [resource("update")], "1 to change"],
    ["destroy", [resource("delete")], "⚠️ **1 to destroy**"],
    ["replace, old one deleted first", [resource("delete", "create")], "⚠️ **1 to replace**"],
    ["replace, new one created first", [resource("create", "delete")], "⚠️ **1 to replace**"],
    ["import", [imported("no-op")], "1 to import"],
    ["import and change at once", [imported("update")], "1 to import, 1 to change"],
    ["nothing", [resource("no-op")], "No changes"],
    ["anything but a managed resource", [{ ...resource("create"), mode: "data" }], "No changes"],
    ["no resources at all", undefined, "No changes"],
    [
      "everything",
      ["delete", "update", "create", "create"].map((action) => resource(action)),
      "2 to add, 1 to change, ⚠️ **1 to destroy**",
    ],
  ])("%s", (_name, resource_changes, expected) => {
    expect(summarizeChanges({ resource_changes })).toBe(expected);
  });

  it("mentions plans that only change outputs or the state", () => {
    const plan = { applyable: true, resource_changes: [resource("no-op")] };
    expect(summarizeChanges(plan)).toBe("Only outputs or state");
  });
});

describe("appliedChanges", () => {
  const log = [
    "live-a  aws_sqs_queue.one: Creating...",
    "live-b  aws_sqs_queue.two: Creating...",
    "aws_sqs_queue.three: Creating...",
    "live-a  aws_sqs_queue.one: Creation complete after 1s",
    "",
    "Apply complete! Resources: 1 added, 0 changed, 0 destroyed.",
    "live-b  Apply complete! Resources: 2 added, 0 changed, 1 destroyed.",
    "live-c  Error: creating the queue",
  ].join("\n");

  it.each([
    ["live-a", "1 added, 0 changed, 0 destroyed"], // Its name is two lines above the counts.
    ["live-b", "2 added, 0 changed, 1 destroyed"],
    ["live-c", undefined],
  ])("%s", (stack, expected) => {
    expect(appliedChanges(log, stack)).toBe(expected);
  });
});

describe("safeLine", () => {
  it("shows that the log group is being deleted, without its ID", () => {
    const line = "eks  aws_cloudwatch_log_group.logs (logs): Destroying...";
    expect(safeLine(`${line} [id=/aws/eks/playground/cluster]`)).toBe(line);
  });
});

describe("isDeployedByCi", () => {
  it.each([
    ["eks", true],
    ["nginx", true],
    ["live-dns", true],
    ["backbone", false],
    ["nginx-2", false],
  ])("%s: %s", (stack, expected) => {
    expect(isDeployedByCi(stack)).toBe(expected);
  });
});

describe("Kubernetes resources", () => {
  it.each([
    [
      "nginx  kubernetes_manifest.namespace (namespace): Creation complete after 1s [id=nginx]",
      "nginx  kubernetes_manifest.namespace (namespace): Creation complete after 1s",
    ],
    [
      "kubernetes_manifest.ingress: Still destroying... [id=nginx/nginx, 00m10s elapsed]",
      "kubernetes_manifest.ingress: Still destroying...",
    ],
    [
      "nginx  kubernetes_manifest.ingress (ingress): Destroying... [id=nginx/nginx]",
      "nginx  kubernetes_manifest.ingress (ingress): Destroying...",
    ],
    [
      "kubernetes_manifest.ingress (ingress): Destruction complete after 1m2s",
      "kubernetes_manifest.ingress (ingress): Destruction complete after 1m2s",
    ],
    ["kubernetes_manifest.ingress: Creating... s3cr3t", undefined],
    ["kubernetes_manifest.ingress: Creation complete after 1s [id=nginx] s3cr3t", undefined],
    ["kubernetes_manifest.token: s3cr3t", undefined],
  ])("logs only progress, without IDs or other text: %s", (line, expected) => {
    expect(safeLine(line)).toBe(expected);
  });

  it("names the ones that failed", () => {
    const log = `nginx  Error: Unauthorized
  with kubernetes_manifest.namespace (namespace),
  on cdk.tf.json line 1, in resource.kubernetes_manifest.namespace:
`;
    expect(failedResources(log)).toBe(`The error text is left out, because it can be sensitive.
kubernetes_manifest.namespace`);
  });
});

describe("errorExcerpt", () => {
  const error = "Error: creating the queue\n\n  with aws_sqs_queue.hello-world,\n";
  const trace = "Invoking Terraform CLI failed with exit code 1\n    at handlers.js:1:2\n";

  it.each([
    ["stops at the stack trace", `Creating...\n${error}${trace}`, error],
    ["starts at a line with a stack name", `Creating...\nlive-a  ${error}`, `live-a  ${error}`],
    ["runs to the end without a stack trace", `Creating...\n${error}`, error],
    [
      "is the last 30 lines if there is no error",
      "a\n".repeat(9) + "b\n".repeat(30),
      "b\n".repeat(30),
    ],
    [
      "has 100 lines at most",
      "Error: long\n" + "a\n".repeat(200),
      "Error: long\n" + "a\n".repeat(99),
    ],
  ])("%s", (_name, log, expected) => {
    expect(errorExcerpt(log)).toBe(expected);
  });
});

describe("planReport", () => {
  const run = {
    commit: "f8a0f25f1f8e329fcbed64209aafbce3f8e5d846",
    url: "https://github.com/TitusEfferian/titusefferian-cdktn/actions/runs/51325316675/attempts/1",
  };
  const planned = (stack: string, plan: string, changes = "1 to add"): PlanResult => ({
    status: "planned",
    stack,
    changes,
    plan,
  });

  it("matches the comment on PR #3", () => {
    const backbone = `
No changes. Your infrastructure matches the configuration.

Terraform has compared your real infrastructure against your configuration
and found no differences, so no changes are needed.
`;
    const liveAccount = `
Terraform used the selected providers to generate the following execution
plan. Resource actions are indicated with the following symbols:
  + create

Terraform will perform the following actions:

  # aws_ebs_encryption_by_default.ebs-encryption will be created
  + resource "aws_ebs_encryption_by_default" "ebs-encryption" {
      + enabled = true
      + id      = (known after apply)
      + region  = "ap-northeast-1"
    }

Plan: 1 to add, 0 to change, 0 to destroy.
`;
    const results = [
      planned("backbone", backbone, "No changes"),
      planned("live-account", liveAccount, "1 to add"),
    ];

    expect(planReport(run, results)).toBe(`### ✅ Terraform plan

Commit f8a0f25f1f8e329fcbed64209aafbce3f8e5d846 · [See the run](https://github.com/TitusEfferian/titusefferian-cdktn/actions/runs/51325316675/attempts/1)

| Stack | Result | Changes | Deployed |
| --- | --- | --- | --- |
| \`backbone\` | ✅ Planned | No changes | by hand |
| \`live-account\` | ✅ Planned | 1 to add | CI on merge |

<details><summary><code>backbone</code></summary>

\`\`\`
${backbone}
\`\`\`

</details>

<details><summary><code>live-account</code></summary>

\`\`\`
${liveAccount}
\`\`\`

</details>
`);
  });

  it("cuts long plans between two lines and stays under GitHub's limit", () => {
    const line = '  + name = "日本語"\n';
    const plan = line.repeat(1_500); // Only 25,500 characters, but 34,500 bytes.
    const markdown = planReport(run, [planned("a", plan), planned("live-b", plan)]);

    expect(Buffer.byteLength(markdown)).toBeLessThanOrEqual(60_000);
    const [, first, note, second] = markdown.split("```\n");
    // Without its whole lines, only the line end before the closing fence is left of each plan.
    expect(first.split(line).join("")).toBe("\n");
    expect(second.split(line).join("")).toBe("\n");
    expect(note).toContain("✂️ Too long for a comment.");
  });

  it("uses a longer fence around a plan that contains one", () => {
    const markdown = planReport(run, [planned("a", "+ text = <<EOT\n```\nEOT\n")]);
    expect(markdown).toContain("\n\n````\n+ text = <<EOT\n```\nEOT\n\n````\n\n");
  });
});

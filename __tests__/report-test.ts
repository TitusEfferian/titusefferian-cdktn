import {
  appliedChanges,
  deployReport,
  errorExcerpt,
  failedResources,
  isDeployedByCi,
  planReport,
  safeLine,
  shortenPlan,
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

  it("keeps the workloads apart, though they have the same kinds of resources", () => {
    const log = [
      "nginx  Apply complete! Resources: 0 added, 0 changed, 0 destroyed.",
      "nifi  kubernetes_manifest.namespace (namespace): Creating...",
      "Apply complete! Resources: 27 added, 0 changed, 0 destroyed.",
    ].join("\n");
    expect(appliedChanges(log, "nginx")).toBe("0 added, 0 changed, 0 destroyed");
    expect(appliedChanges(log, "nifi")).toBe("27 added, 0 changed, 0 destroyed");
  });
});

describe("safeLine", () => {
  it("shows that the log group is being deleted, without its ID", () => {
    const line = "eks  aws_cloudwatch_log_group.logs (logs): Destroying...";
    expect(safeLine(`${line} [id=/aws/eks/playground/cluster]`)).toBe(line);
  });

  it.each([
    "nifi  module.node-key.aws_secretsmanager_secret.this[0]: Creation complete after 1s",
    "tls_self_signed_cert.node-certificate (node-certificate): Creation complete after 0s",
    "nifi  time_sleep.pod-identity-ready (pod-identity-ready): Still creating...",
  ])("shows the progress of every kind of resource that NiFi has: %s", (line) => {
    expect(safeLine(`${line} [id=1234]`)).toBe(line);
  });
});

describe("isDeployedByCi", () => {
  it.each([
    ["budget", true],
    ["eks", true],
    ["argocd", true],
    ["nginx", true],
    ["nifi", true],
    ["vercel", true],
    ["live-dns", true],
    ["backbone", false],
    ["budget-2", false],
    ["argocd-2", false],
    ["nginx-2", false],
    ["nifi-2", false],
    ["vercel-2", false],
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

describe("Vercel resources", () => {
  it("logs their progress without IDs", () => {
    const line = "vercel  vercel_project_domain.short-domain (short-domain): Import complete";
    expect(safeLine(`${line} [id=site.vercel.app]`)).toBe(line);
  });

  it("finds the counts", () => {
    const counts = "4 imported, 0 added, 0 changed, 0 destroyed";
    expect(appliedChanges(`vercel  Apply complete! Resources: ${counts}.`, "vercel")).toBe(counts);
  });
});

// Both pipelines comment on the same PR.
describe("titles", () => {
  const aws = { commit: "abc", url: "https://example.com" };
  const vercel = { ...aws, pipeline: "Vercel" } as const;
  const planned: PlanResult = { status: "planned", stack: "a", changes: "No changes", plan: "" };
  const failed: PlanResult = { status: "failed", stack: "a", error: "" };

  it.each([
    [planReport(aws, [planned]), "### ✅ Terraform plan"],
    [planReport(aws, [failed]), "### ❌ Terraform plan failed"],
    [deployReport(aws, []), "### ✅ Deployed"],
    [deployReport(aws, [], "Error"), "### ❌ Deploy failed"],
    [planReport(vercel, [planned]), "### ✅ Vercel: Terraform plan"],
    [planReport(vercel, [failed]), "### ❌ Vercel: Terraform plan failed"],
    [deployReport(vercel, []), "### ✅ Vercel: Deployed"],
    [deployReport(vercel, [], "Error"), "### ❌ Vercel: Deploy failed"],
  ])("%#: names Vercel only in its own", (markdown, title) => {
    expect(markdown.split("\n")[0]).toBe(title);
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

// All plans but the replacement are what Terraform really prints.
describe("shortenPlan", () => {
  const leftOut = (sign: string) =>
    `      ${sign} object   = (left out, because it repeats the manifest)`;
  const ingressClass = `      + object   = {
          + apiVersion = "networking.k8s.io/v1"
          + kind       = "IngressClass"
          + metadata   = {
              + annotations                = (known after apply)
              + creationTimestamp          = (known after apply)
              + deletionGracePeriodSeconds = (known after apply)
              + deletionTimestamp          = (known after apply)
              + finalizers                 = (known after apply)
              + generateName               = (known after apply)
              + generation                 = (known after apply)
              + labels                     = (known after apply)
              + managedFields              = (known after apply)
              + name                       = "nifi"
              + namespace                  = (known after apply)
              + ownerReferences            = (known after apply)
              + resourceVersion            = (known after apply)
              + selfLink                   = (known after apply)
              + uid                        = (known after apply)
            }
          + spec       = {
              + controller = "eks.amazonaws.com/alb"
              + parameters = {
                  + apiGroup  = (known after apply)
                  + kind      = (known after apply)
                  + name      = (known after apply)
                  + namespace = (known after apply)
                  + scope     = (known after apply)
                }
            }
        }`;
  const serviceAccount = `      + object   = {
          + apiVersion                   = "v1"
          + automountServiceAccountToken = (known after apply)
          + imagePullSecrets             = (known after apply)
          + kind                         = "ServiceAccount"
          + metadata                     = {
              + annotations                = (known after apply)
              + creationTimestamp          = (known after apply)
              + deletionGracePeriodSeconds = (known after apply)
              + deletionTimestamp          = (known after apply)
              + finalizers                 = (known after apply)
              + generateName               = (known after apply)
              + generation                 = (known after apply)
              + labels                     = (known after apply)
              + managedFields              = (known after apply)
              + name                       = "nifi"
              + namespace                  = "nifi"
              + ownerReferences            = (known after apply)
              + resourceVersion            = (known after apply)
              + selfLink                   = (known after apply)
              + uid                        = (known after apply)
            }
          + secrets                      = (known after apply)
        }`;
  const created = (first: string, second: string) => `
Terraform will perform the following actions:

  # kubernetes_manifest.alb-class will be created
  + resource "kubernetes_manifest" "alb-class" {
      + manifest = {
          + apiVersion = "networking.k8s.io/v1"
          + kind       = "IngressClass"
          + metadata   = {
              + name = "nifi"
            }
          + spec       = {
              + controller = "eks.amazonaws.com/alb"
            }
        }
${first}
    }

  # kubernetes_manifest.service-account will be created
  + resource "kubernetes_manifest" "service-account" {
      + manifest = {
          + apiVersion = "v1"
          + kind       = "ServiceAccount"
          + metadata   = {
              + name      = "nifi"
              + namespace = "nifi"
            }
        }
${second}
    }

  # time_sleep.pod-identity-ready will be created
  + resource "time_sleep" "pod-identity-ready" {
      + create_duration = "30s"
      + id              = (known after apply)
    }

Plan: 3 to add, 0 to change, 0 to destroy.
`;

  const oldNamespace = `      - object   = {
          - apiVersion = "v1"
          - kind       = "Namespace"
          - metadata   = {
              - annotations                = null
              - creationTimestamp          = null
              - deletionGracePeriodSeconds = null
              - deletionTimestamp          = null
              - finalizers                 = null
              - generateName               = null
              - generation                 = null
              - labels                     = {
                  - "kubernetes.io/metadata.name" = "nifi"
                }
              - managedFields              = null
              - name                       = "nifi"
              - namespace                  = null
              - ownerReferences            = null
              - resourceVersion            = null
              - selfLink                   = null
              - uid                        = null
            }
          - spec       = {
              - finalizers = [
                  - "kubernetes",
                ]
            }
        } -> null`;
  const oldServiceAccount = `      - object   = {
          - apiVersion                   = "v1"
          - automountServiceAccountToken = null
          - imagePullSecrets             = null
          - kind                         = "ServiceAccount"
          - metadata                     = {
              - annotations                = null
              - creationTimestamp          = null
              - deletionGracePeriodSeconds = null
              - deletionTimestamp          = null
              - finalizers                 = null
              - generateName               = null
              - generation                 = null
              - labels                     = null
              - managedFields              = null
              - name                       = "nifi"
              - namespace                  = "nifi"
              - ownerReferences            = null
              - resourceVersion            = null
              - selfLink                   = null
              - uid                        = null
            }
          - secrets                      = null
        } -> null`;
  const deleted = (first: string, second: string) => `
Terraform will perform the following actions:

  # kubernetes_manifest.namespace will be destroyed
  # (because kubernetes_manifest.namespace is not in configuration)
  - resource "kubernetes_manifest" "namespace" {
      - manifest = {
          - apiVersion = "v1"
          - kind       = "Namespace"
          - metadata   = {
              - name = "nifi"
            }
        } -> null
${first}
    }

  # kubernetes_manifest.service-account will be destroyed
  # (because kubernetes_manifest.service-account is not in configuration)
  - resource "kubernetes_manifest" "service-account" {
      - manifest = {
          - apiVersion = "v1"
          - kind       = "ServiceAccount"
          - metadata   = {
              - name      = "nifi"
              - namespace = "nifi"
            }
        } -> null
${second}
    }

  # time_sleep.pod-identity-ready will be destroyed
  # (because time_sleep.pod-identity-ready is not in configuration)
  - resource "time_sleep" "pod-identity-ready" {
      - create_duration = "1s" -> null
      - id              = "2026-12-27T12:39:37Z" -> null
    }

Plan: 0 to add, 0 to change, 3 to destroy.
`;

  // Objects go on after their first inner brace, so ending there would show.
  it("leaves out only the copy of each new Kubernetes object, and says so", () => {
    const plan = shortenPlan(created(ingressClass, serviceAccount));
    expect(plan).toBe(created(leftOut("+"), leftOut("+")));
  });

  it("does the same for objects that are deleted", () => {
    const plan = shortenPlan(deleted(oldNamespace, oldServiceAccount));
    expect(plan).toBe(deleted(leftOut("-"), leftOut("-")));
  });

  it.each([
    // Somebody scaled NiFi with kubectl. The plan shows it nowhere else.
    [
      "a change that was made by hand",
      `
  # kubernetes_manifest.stateful-set will be updated in-place
  ~ resource "kubernetes_manifest" "stateful-set" {
      ~ object   = {
          ~ spec       = {
              ~ replicas                             = 2 -> 3
                # (10 unchanged attributes hidden)
            }
            # (3 unchanged attributes hidden)
        }
        # (1 unchanged attribute hidden)
    }

Plan: 0 to add, 1 to change, 0 to destroy.
`,
    ],
    [
      "an object that is replaced",
      `
  # kubernetes_manifest.config must be replaced
-/+ resource "kubernetes_manifest" "config" {
      ~ object   = {
          - apiVersion = "v1"
          - kind       = "ConfigMap"
          - metadata   = {
              - name = "nifi"
            }
        } -> (known after apply)
        # (1 unchanged attribute hidden)
    }

Plan: 1 to add, 0 to change, 1 to destroy.
`,
    ],
    [
      "a plan without Kubernetes objects",
      `
  # aws_route53_record.record will be created
  + resource "aws_route53_record" "record" {
      + allow_overwrite = (known after apply)
      + fqdn            = (known after apply)
      + id              = (known after apply)
      + name            = "nifi.titusefferian.dev"
      + type            = "A"
      + zone_id         = "Z0915032XZOAG0XGWHL5"

      + alias {
          + evaluate_target_health = false
          + name                   = (known after apply)
          + zone_id                = "Z14GRHDCWA56QT"
        }
    }

Plan: 1 to add, 0 to change, 0 to destroy.
`,
    ],
  ])("doesn't touch %s", (_name, plan) => {
    expect(shortenPlan(plan)).toBe(plan);
  });

  it("shortens the plan in the comment, or the end of a long one is cut off", () => {
    const plan = created(ingressClass, serviceAccount);
    const result = { status: "planned", stack: "nifi", changes: "3 to add", plan } as const;
    const markdown = planReport({ commit: "abc", url: "https://example.com" }, [result]);
    expect(markdown).toContain(created(leftOut("+"), leftOut("+")));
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

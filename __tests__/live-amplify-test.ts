import { Testing } from "cdktn";
import { targetVersions } from "../cdktf.json";
import { LiveAmplifyStack } from "../stack/live-amplify-stack";

const ROLE = "arn:aws:iam::588497192517:role/service-role/AmplifySSRLoggingRole";

// The backend of testing-federate-gen-2: Terraform address, import ID and settings.
// depends_on and the references record the order to destroy in: what depends on something goes first.
const FROZEN = { lifecycle: { prevent_destroy: true, ignore_changes: "all" } };
const NO_ACCESS = '{"Version":"2012-10-17","Statement":[]}';
const BACKEND: [address: string, importId: string, settings: object][] = [
  [
    "aws_cloudwatch_log_group.testing-federate-gen-2-logs-AmplifyBranchLinkerCusto-XOnR9sUGpODT",
    "/aws/lambda/amplify-d302uycf4eux83-ma-AmplifyBranchLinkerCusto-XOnR9sUGpODT",
    {
      ...FROZEN,
      name: "/aws/lambda/amplify-d302uycf4eux83-ma-AmplifyBranchLinkerCusto-XOnR9sUGpODT",
    },
  ],
  [
    "aws_cloudwatch_log_group.testing-federate-gen-2-logs-AmplifyBranchLinkerCusto-grX6Phr4AcLM",
    "/aws/lambda/amplify-d302uycf4eux83-ma-AmplifyBranchLinkerCusto-grX6Phr4AcLM",
    {
      ...FROZEN,
      name: "/aws/lambda/amplify-d302uycf4eux83-ma-AmplifyBranchLinkerCusto-grX6Phr4AcLM",
    },
  ],
  [
    "aws_cloudwatch_log_group.testing-federate-gen-2-logs-SecretFetcherResourcePro-VzjP2VZjaPmW",
    "/aws/lambda/amplify-d302uycf4eux83-ma-SecretFetcherResourcePro-VzjP2VZjaPmW",
    {
      ...FROZEN,
      name: "/aws/lambda/amplify-d302uycf4eux83-ma-SecretFetcherResourcePro-VzjP2VZjaPmW",
    },
  ],
  [
    "aws_cloudwatch_log_group.testing-federate-gen-2-logs-SecretFetcherResourcePro-qtDywixYGC1j",
    "/aws/lambda/amplify-d302uycf4eux83-ma-SecretFetcherResourcePro-qtDywixYGC1j",
    {
      ...FROZEN,
      name: "/aws/lambda/amplify-d302uycf4eux83-ma-SecretFetcherResourcePro-qtDywixYGC1j",
    },
  ],
  [
    "aws_cloudwatch_log_group.testing-federate-gen-2-logs-CustomCDKBucketDeploymen-ieEvfMLFefSL",
    "/aws/lambda/amplify-d302uycf4eux83-ma-CustomCDKBucketDeploymen-ieEvfMLFefSL",
    {
      ...FROZEN,
      name: "/aws/lambda/amplify-d302uycf4eux83-ma-CustomCDKBucketDeploymen-ieEvfMLFefSL",
    },
  ],
  [
    "aws_cloudwatch_log_group.testing-federate-gen-2-logs-CustomS3AutoDeleteObject-JPs0zl5cdvnx",
    "/aws/lambda/amplify-d302uycf4eux83-ma-CustomS3AutoDeleteObject-JPs0zl5cdvnx",
    {
      ...FROZEN,
      name: "/aws/lambda/amplify-d302uycf4eux83-ma-CustomS3AutoDeleteObject-JPs0zl5cdvnx",
    },
  ],
  [
    "aws_cloudwatch_log_group.testing-federate-gen-2-logs-TableManagerCustomProvid-aPsvzC2oY5xC",
    "/aws/lambda/amplify-d302uycf4eux83-ma-TableManagerCustomProvid-aPsvzC2oY5xC",
    {
      ...FROZEN,
      name: "/aws/lambda/amplify-d302uycf4eux83-ma-TableManagerCustomProvid-aPsvzC2oY5xC",
    },
  ],
  [
    "aws_cloudwatch_log_group.testing-federate-gen-2-logs-TableManagerCustomProvid-WthSGe4eBjbd",
    "/aws/lambda/amplify-d302uycf4eux83-ma-TableManagerCustomProvid-WthSGe4eBjbd",
    {
      ...FROZEN,
      name: "/aws/lambda/amplify-d302uycf4eux83-ma-TableManagerCustomProvid-WthSGe4eBjbd",
    },
  ],
  [
    "aws_cloudwatch_log_group.testing-federate-gen-2-logs-AmplifyBranchLinkerCusto-Dz6xA8xgCu0d",
    "/aws/lambda/amplify-d302uycf4eux83-ma-AmplifyBranchLinkerCusto-Dz6xA8xgCu0d",
    {
      ...FROZEN,
      name: "/aws/lambda/amplify-d302uycf4eux83-ma-AmplifyBranchLinkerCusto-Dz6xA8xgCu0d",
    },
  ],
  [
    "aws_cloudwatch_log_group.testing-federate-gen-2-logs-AmplifyBranchLinkerCusto-UhQ85vn8QENc",
    "/aws/lambda/amplify-d302uycf4eux83-ma-AmplifyBranchLinkerCusto-UhQ85vn8QENc",
    {
      ...FROZEN,
      name: "/aws/lambda/amplify-d302uycf4eux83-ma-AmplifyBranchLinkerCusto-UhQ85vn8QENc",
    },
  ],
  [
    "aws_cloudwatch_log_group.testing-federate-gen-2-logs-SecretFetcherResourcePro-cPiSWcr1IOEf",
    "/aws/lambda/amplify-d302uycf4eux83-ma-SecretFetcherResourcePro-cPiSWcr1IOEf",
    {
      ...FROZEN,
      name: "/aws/lambda/amplify-d302uycf4eux83-ma-SecretFetcherResourcePro-cPiSWcr1IOEf",
    },
  ],
  [
    "aws_cloudwatch_log_group.testing-federate-gen-2-logs-SecretFetcherResourcePro-yA8iyjRv6HKz",
    "/aws/lambda/amplify-d302uycf4eux83-ma-SecretFetcherResourcePro-yA8iyjRv6HKz",
    {
      ...FROZEN,
      name: "/aws/lambda/amplify-d302uycf4eux83-ma-SecretFetcherResourcePro-yA8iyjRv6HKz",
    },
  ],
  [
    "aws_cloudformation_stack.testing-federate-gen-2-backend",
    "amplify-d302uycf4eux83-main-branch-8f1aa01ca6",
    {
      ...FROZEN,
      name: "amplify-d302uycf4eux83-main-branch-8f1aa01ca6",
      depends_on: [
        "aws_amplify_branch.testing-federate-gen-2-main",
        "aws_cloudwatch_log_group.testing-federate-gen-2-logs-AmplifyBranchLinkerCusto-XOnR9sUGpODT",
        "aws_cloudwatch_log_group.testing-federate-gen-2-logs-AmplifyBranchLinkerCusto-grX6Phr4AcLM",
        "aws_cloudwatch_log_group.testing-federate-gen-2-logs-SecretFetcherResourcePro-VzjP2VZjaPmW",
        "aws_cloudwatch_log_group.testing-federate-gen-2-logs-SecretFetcherResourcePro-qtDywixYGC1j",
        "aws_cloudwatch_log_group.testing-federate-gen-2-logs-CustomCDKBucketDeploymen-ieEvfMLFefSL",
        "aws_cloudwatch_log_group.testing-federate-gen-2-logs-CustomS3AutoDeleteObject-JPs0zl5cdvnx",
        "aws_cloudwatch_log_group.testing-federate-gen-2-logs-TableManagerCustomProvid-aPsvzC2oY5xC",
        "aws_cloudwatch_log_group.testing-federate-gen-2-logs-TableManagerCustomProvid-WthSGe4eBjbd",
        "aws_cloudwatch_log_group.testing-federate-gen-2-logs-AmplifyBranchLinkerCusto-Dz6xA8xgCu0d",
        "aws_cloudwatch_log_group.testing-federate-gen-2-logs-AmplifyBranchLinkerCusto-UhQ85vn8QENc",
        "aws_cloudwatch_log_group.testing-federate-gen-2-logs-SecretFetcherResourcePro-cPiSWcr1IOEf",
        "aws_cloudwatch_log_group.testing-federate-gen-2-logs-SecretFetcherResourcePro-yA8iyjRv6HKz",
      ],
    },
  ],
  [
    "aws_iam_role.testing-federate-gen-2-service-role",
    "AmplifySSRLoggingRole-d87ea0cf-5187-4a3f-998e-5f65045fa3f7",
    {
      ...FROZEN,
      name: "AmplifySSRLoggingRole-d87ea0cf-5187-4a3f-998e-5f65045fa3f7",
      path: "/service-role/",
      assume_role_policy: NO_ACCESS,
    },
  ],
  [
    "aws_iam_policy.testing-federate-gen-2-service-role-logging-policy",
    "arn:aws:iam::588497192517:policy/service-role/AmplifySSRLoggingPolicy-d87ea0cf-5187-4a3f-998e-5f65045fa3f7",
    {
      ...FROZEN,
      name: "AmplifySSRLoggingPolicy-d87ea0cf-5187-4a3f-998e-5f65045fa3f7",
      path: "/service-role/",
      policy: NO_ACCESS,
    },
  ],
  [
    "aws_iam_role_policy_attachment.testing-federate-gen-2-service-role-logging",
    "AmplifySSRLoggingRole-d87ea0cf-5187-4a3f-998e-5f65045fa3f7/arn:aws:iam::588497192517:policy/service-role/AmplifySSRLoggingPolicy-d87ea0cf-5187-4a3f-998e-5f65045fa3f7",
    {
      ...FROZEN,
      role: "${aws_iam_role.testing-federate-gen-2-service-role.name}",
      policy_arn: "${aws_iam_policy.testing-federate-gen-2-service-role-logging-policy.arn}",
    },
  ],
  [
    "aws_iam_role_policy_attachment.testing-federate-gen-2-service-role-deploy",
    "AmplifySSRLoggingRole-d87ea0cf-5187-4a3f-998e-5f65045fa3f7/arn:aws:iam::aws:policy/service-role/AmplifyBackendDeployFullAccess",
    {
      ...FROZEN,
      role: "${aws_iam_role.testing-federate-gen-2-service-role.name}",
      policy_arn: "arn:aws:iam::aws:policy/service-role/AmplifyBackendDeployFullAccess",
    },
  ],
  [
    "aws_cloudwatch_log_group.testing-federate-gen-2-old-logs-AmplifyBranchLinkerCusto-h9wkEmNiY2OM",
    "/aws/lambda/amplify-d3cg7ykmt7ddo9-ma-AmplifyBranchLinkerCusto-h9wkEmNiY2OM",
    {
      ...FROZEN,
      name: "/aws/lambda/amplify-d3cg7ykmt7ddo9-ma-AmplifyBranchLinkerCusto-h9wkEmNiY2OM",
    },
  ],
  [
    "aws_cloudwatch_log_group.testing-federate-gen-2-old-logs-AmplifyBranchLinkerCusto-n5RXKgb4okjd",
    "/aws/lambda/amplify-d3cg7ykmt7ddo9-ma-AmplifyBranchLinkerCusto-n5RXKgb4okjd",
    {
      ...FROZEN,
      name: "/aws/lambda/amplify-d3cg7ykmt7ddo9-ma-AmplifyBranchLinkerCusto-n5RXKgb4okjd",
    },
  ],
  [
    "aws_cloudwatch_log_group.testing-federate-gen-2-old-logs-CustomCDKBucketDeploymen-hvtsNPdIY7aF",
    "/aws/lambda/amplify-d3cg7ykmt7ddo9-ma-CustomCDKBucketDeploymen-hvtsNPdIY7aF",
    {
      ...FROZEN,
      name: "/aws/lambda/amplify-d3cg7ykmt7ddo9-ma-CustomCDKBucketDeploymen-hvtsNPdIY7aF",
    },
  ],
  [
    "aws_cloudwatch_log_group.testing-federate-gen-2-old-logs-CustomS3AutoDeleteObject-bbtvYPUhArMK",
    "/aws/lambda/amplify-d3cg7ykmt7ddo9-ma-CustomS3AutoDeleteObject-bbtvYPUhArMK",
    {
      ...FROZEN,
      name: "/aws/lambda/amplify-d3cg7ykmt7ddo9-ma-CustomS3AutoDeleteObject-bbtvYPUhArMK",
    },
  ],
  [
    "aws_cloudwatch_log_group.testing-federate-gen-2-old-logs-TableManagerCustomProvid-E0W0kgyUwA4F",
    "/aws/lambda/amplify-d3cg7ykmt7ddo9-ma-TableManagerCustomProvid-E0W0kgyUwA4F",
    {
      ...FROZEN,
      name: "/aws/lambda/amplify-d3cg7ykmt7ddo9-ma-TableManagerCustomProvid-E0W0kgyUwA4F",
    },
  ],
  [
    "aws_cloudwatch_log_group.testing-federate-gen-2-old-logs-TableManagerCustomProvid-cXyidSmuMmNM",
    "/aws/lambda/amplify-d3cg7ykmt7ddo9-ma-TableManagerCustomProvid-cXyidSmuMmNM",
    {
      ...FROZEN,
      name: "/aws/lambda/amplify-d3cg7ykmt7ddo9-ma-TableManagerCustomProvid-cXyidSmuMmNM",
    },
  ],
  [
    "aws_cloudwatch_log_group.testing-federate-gen-2-old-logs-SecretFetcherResourcePro-0NsYyZqRVN24",
    "/aws/lambda/amplify-d3cg7ykmt7ddo9-ma-SecretFetcherResourcePro-0NsYyZqRVN24",
    {
      ...FROZEN,
      name: "/aws/lambda/amplify-d3cg7ykmt7ddo9-ma-SecretFetcherResourcePro-0NsYyZqRVN24",
    },
  ],
  [
    "aws_cloudwatch_log_group.testing-federate-gen-2-old-logs-SecretFetcherResourcePro-0tFq4pLqkqtO",
    "/aws/lambda/amplify-d3cg7ykmt7ddo9-ma-SecretFetcherResourcePro-0tFq4pLqkqtO",
    {
      ...FROZEN,
      name: "/aws/lambda/amplify-d3cg7ykmt7ddo9-ma-SecretFetcherResourcePro-0tFq4pLqkqtO",
    },
  ],
  [
    "aws_cloudwatch_log_group.testing-federate-gen-2-old-logs-SecretFetcherResourcePro-28cdeF6YISj6",
    "/aws/lambda/amplify-d3cg7ykmt7ddo9-ma-SecretFetcherResourcePro-28cdeF6YISj6",
    {
      ...FROZEN,
      name: "/aws/lambda/amplify-d3cg7ykmt7ddo9-ma-SecretFetcherResourcePro-28cdeF6YISj6",
    },
  ],
  [
    "aws_cloudwatch_log_group.testing-federate-gen-2-old-logs-SecretFetcherResourcePro-47Y2tCPerBxz",
    "/aws/lambda/amplify-d3cg7ykmt7ddo9-ma-SecretFetcherResourcePro-47Y2tCPerBxz",
    {
      ...FROZEN,
      name: "/aws/lambda/amplify-d3cg7ykmt7ddo9-ma-SecretFetcherResourcePro-47Y2tCPerBxz",
    },
  ],
  [
    "aws_cloudwatch_log_group.testing-federate-gen-2-old-logs-SecretFetcherResourcePro-8P7mJf1FBpLC",
    "/aws/lambda/amplify-d3cg7ykmt7ddo9-ma-SecretFetcherResourcePro-8P7mJf1FBpLC",
    {
      ...FROZEN,
      name: "/aws/lambda/amplify-d3cg7ykmt7ddo9-ma-SecretFetcherResourcePro-8P7mJf1FBpLC",
    },
  ],
  [
    "aws_cloudwatch_log_group.testing-federate-gen-2-old-logs-SecretFetcherResourcePro-IHONezWSMHFR",
    "/aws/lambda/amplify-d3cg7ykmt7ddo9-ma-SecretFetcherResourcePro-IHONezWSMHFR",
    {
      ...FROZEN,
      name: "/aws/lambda/amplify-d3cg7ykmt7ddo9-ma-SecretFetcherResourcePro-IHONezWSMHFR",
    },
  ],
  [
    "aws_cloudwatch_log_group.testing-federate-gen-2-old-logs-SecretFetcherResourcePro-IJmqIWZFvfdC",
    "/aws/lambda/amplify-d3cg7ykmt7ddo9-ma-SecretFetcherResourcePro-IJmqIWZFvfdC",
    {
      ...FROZEN,
      name: "/aws/lambda/amplify-d3cg7ykmt7ddo9-ma-SecretFetcherResourcePro-IJmqIWZFvfdC",
    },
  ],
  [
    "aws_cloudwatch_log_group.testing-federate-gen-2-old-logs-SecretFetcherResourcePro-KCdS1Hz3R8wK",
    "/aws/lambda/amplify-d3cg7ykmt7ddo9-ma-SecretFetcherResourcePro-KCdS1Hz3R8wK",
    {
      ...FROZEN,
      name: "/aws/lambda/amplify-d3cg7ykmt7ddo9-ma-SecretFetcherResourcePro-KCdS1Hz3R8wK",
    },
  ],
  [
    "aws_cloudwatch_log_group.testing-federate-gen-2-old-logs-SecretFetcherResourcePro-NVbhdA1DCS8d",
    "/aws/lambda/amplify-d3cg7ykmt7ddo9-ma-SecretFetcherResourcePro-NVbhdA1DCS8d",
    {
      ...FROZEN,
      name: "/aws/lambda/amplify-d3cg7ykmt7ddo9-ma-SecretFetcherResourcePro-NVbhdA1DCS8d",
    },
  ],
  [
    "aws_cloudwatch_log_group.testing-federate-gen-2-old-logs-SecretFetcherResourcePro-Plzs3zgMaVv5",
    "/aws/lambda/amplify-d3cg7ykmt7ddo9-ma-SecretFetcherResourcePro-Plzs3zgMaVv5",
    {
      ...FROZEN,
      name: "/aws/lambda/amplify-d3cg7ykmt7ddo9-ma-SecretFetcherResourcePro-Plzs3zgMaVv5",
    },
  ],
  [
    "aws_cloudwatch_log_group.testing-federate-gen-2-old-logs-SecretFetcherResourcePro-bdD88Y8QA3ky",
    "/aws/lambda/amplify-d3cg7ykmt7ddo9-ma-SecretFetcherResourcePro-bdD88Y8QA3ky",
    {
      ...FROZEN,
      name: "/aws/lambda/amplify-d3cg7ykmt7ddo9-ma-SecretFetcherResourcePro-bdD88Y8QA3ky",
    },
  ],
  [
    "aws_cloudwatch_log_group.testing-federate-gen-2-old-logs-SecretFetcherResourcePro-ptBtSeg24LBz",
    "/aws/lambda/amplify-d3cg7ykmt7ddo9-ma-SecretFetcherResourcePro-ptBtSeg24LBz",
    {
      ...FROZEN,
      name: "/aws/lambda/amplify-d3cg7ykmt7ddo9-ma-SecretFetcherResourcePro-ptBtSeg24LBz",
    },
  ],
  [
    "aws_iam_role.testing-federate-gen-2-old-service-role",
    "AmplifySSRLoggingRole-26b9f62e-ad26-4c1b-aae7-b9da8fa2beed",
    {
      ...FROZEN,
      name: "AmplifySSRLoggingRole-26b9f62e-ad26-4c1b-aae7-b9da8fa2beed",
      path: "/service-role/",
      assume_role_policy: NO_ACCESS,
    },
  ],
  [
    "aws_iam_policy.testing-federate-gen-2-old-service-role-logging-policy",
    "arn:aws:iam::588497192517:policy/service-role/AmplifySSRLoggingPolicy-26b9f62e-ad26-4c1b-aae7-b9da8fa2beed",
    {
      ...FROZEN,
      name: "AmplifySSRLoggingPolicy-26b9f62e-ad26-4c1b-aae7-b9da8fa2beed",
      path: "/service-role/",
      policy: NO_ACCESS,
    },
  ],
  [
    "aws_iam_role_policy_attachment.testing-federate-gen-2-old-service-role-logging",
    "AmplifySSRLoggingRole-26b9f62e-ad26-4c1b-aae7-b9da8fa2beed/arn:aws:iam::588497192517:policy/service-role/AmplifySSRLoggingPolicy-26b9f62e-ad26-4c1b-aae7-b9da8fa2beed",
    {
      ...FROZEN,
      role: "${aws_iam_role.testing-federate-gen-2-old-service-role.name}",
      policy_arn: "${aws_iam_policy.testing-federate-gen-2-old-service-role-logging-policy.arn}",
    },
  ],
  [
    "aws_iam_role_policy_attachment.testing-federate-gen-2-old-service-role-deploy",
    "AmplifySSRLoggingRole-26b9f62e-ad26-4c1b-aae7-b9da8fa2beed/arn:aws:iam::aws:policy/service-role/AmplifyBackendDeployFullAccess",
    {
      ...FROZEN,
      role: "${aws_iam_role.testing-federate-gen-2-old-service-role.name}",
      policy_arn: "arn:aws:iam::aws:policy/service-role/AmplifyBackendDeployFullAccess",
    },
  ],
];

describe("LiveAmplifyStack", () => {
  const app = Testing.app({ context: { targetVersions } }); // Testing doesn't read cdktf.json.
  const stack = new LiveAmplifyStack(app, "live-amplify");
  const { resource, import: imports, ...blocks } = JSON.parse(Testing.synth(stack, true));

  // toEqual on the whole object, so an extra setting fails too: it would change AWS.
  // The keys are the Terraform addresses. If one changes, Terraform wants to replace the resource.
  it("manages only these resources, and protects them", () => {
    const lifecycle = { prevent_destroy: true };
    const singapore = { lifecycle, region: "ap-southeast-1" };
    const spa = { custom_rule: [{ source: "/<*>", target: "/index.html", status: "404-200" }] };
    const github = (repo: string, role: string) => ({
      name: repo,
      repository: `https://github.com/TitusEfferian/${repo}`,
      iam_service_role_arn: `${ROLE}-${role}`,
    });
    const branch = (appId: string, name: string, framework: string) => ({
      app_id: `\${aws_amplify_app.${appId}.id}`,
      branch_name: name,
      stage: "PRODUCTION",
      framework,
    });

    const backend: Record<string, Record<string, object>> = {};
    for (const [address, , settings] of BACKEND) {
      const [type, id] = address.split(".");
      (backend[type] ??= {})[id] = settings;
    }

    expect(resource).toEqual({
      ...backend,
      aws_amplify_app: {
        "testing-federate-gen-2": {
          ...github("testing-federate-gen-2", "d87ea0cf-5187-4a3f-998e-5f65045fa3f7"),
          iam_service_role_arn: "${aws_iam_role.testing-federate-gen-2-service-role.arn}",
          ...spa,
          lifecycle,
        },
        "japanese-law-ai": {
          ...github("japanese-law-ai", "4b075641-1d88-4def-8ce0-0878e6483abc"),
          ...spa,
          platform: "WEB_COMPUTE",
          lifecycle,
        },
        "lawyer-ai": {
          ...github("lawyer-ai", "3b062a82-d0fc-40a6-9ef8-849cf3a6d77c"),
          ...spa,
          platform: "WEB_COMPUTE",
          ...singapore,
        },
      },
      aws_amplify_branch: {
        "testing-federate-gen-2-main": {
          ...branch("testing-federate-gen-2", "main", "Web"),
          lifecycle,
        },
        "japanese-law-ai-master": {
          ...branch("japanese-law-ai", "master", "Next.js - SSR"),
          lifecycle,
        },
        "lawyer-ai-master": { ...branch("lawyer-ai", "master", "Next.js - SSR"), ...singapore },
      },
    });
  });

  it("imports the existing resources", () => {
    expect(imports).toEqual([
      { to: "aws_amplify_app.testing-federate-gen-2", id: "d302uycf4eux83" },
      { to: "aws_amplify_branch.testing-federate-gen-2-main", id: "d302uycf4eux83/main" },
      { to: "aws_amplify_app.japanese-law-ai", id: "d3f8c2qe75sstx" },
      { to: "aws_amplify_branch.japanese-law-ai-master", id: "d3f8c2qe75sstx/master" },
      { to: "aws_amplify_app.lawyer-ai", id: "d4wykndjqpzrb@ap-southeast-1" },
      { to: "aws_amplify_branch.lawyer-ai-master", id: "d4wykndjqpzrb/master@ap-southeast-1" },
      ...BACKEND.map(([to, id]) => ({ to, id })),
    ]);
  });

  it("has an import for every resource, or Terraform would create it", () => {
    const addresses = Object.entries<object>(resource).flatMap(([type, resources]) =>
      Object.keys(resources).map((id) => `${type}.${id}`),
    );
    expect(imports.map(({ to }: { to: string }) => to).sort()).toEqual(addresses.sort());
  });

  // Resources without a region of their own are in this one.
  it("uses only this account and region, and has no other blocks", () => {
    const { provider, terraform, ...others } = blocks;
    expect(provider).toEqual({
      aws: [{ region: "ap-northeast-1", allowed_account_ids: ["588497192517"] }],
    });
    expect(Object.keys(others)).toEqual([]);
  });
});

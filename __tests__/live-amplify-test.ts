import { Testing } from "cdktn";
import { targetVersions } from "../cdktf.json";
import { LiveAmplifyStack } from "../stack/live-amplify-stack";

const ROLE = "arn:aws:iam::588497192517:role/service-role/AmplifySSRLoggingRole";

// The backend of testing-federate-gen-2, as rows of Terraform address, import ID and settings.
// depends_on and the references record the order to destroy in: what depends on something goes first.
type Row = [address: string, importId: string, settings: object];
const FROZEN = { lifecycle: { prevent_destroy: true, ignore_changes: "all" } };
const NO_ACCESS = '{"Version":"2012-10-17","Statement":[]}';
const LOG_GROUPS = `
  AmplifyBranchLinkerCusto-XOnR9sUGpODT AmplifyBranchLinkerCusto-grX6Phr4AcLM
  SecretFetcherResourcePro-VzjP2VZjaPmW SecretFetcherResourcePro-qtDywixYGC1j
  CustomCDKBucketDeploymen-ieEvfMLFefSL CustomS3AutoDeleteObject-JPs0zl5cdvnx
  TableManagerCustomProvid-aPsvzC2oY5xC TableManagerCustomProvid-WthSGe4eBjbd
  AmplifyBranchLinkerCusto-Dz6xA8xgCu0d AmplifyBranchLinkerCusto-UhQ85vn8QENc
  SecretFetcherResourcePro-cPiSWcr1IOEf SecretFetcherResourcePro-yA8iyjRv6HKz
`;
const OLD_LOG_GROUPS = `
  AmplifyBranchLinkerCusto-h9wkEmNiY2OM AmplifyBranchLinkerCusto-n5RXKgb4okjd
  CustomCDKBucketDeploymen-hvtsNPdIY7aF CustomS3AutoDeleteObject-bbtvYPUhArMK
  TableManagerCustomProvid-E0W0kgyUwA4F TableManagerCustomProvid-cXyidSmuMmNM
  SecretFetcherResourcePro-0NsYyZqRVN24 SecretFetcherResourcePro-0tFq4pLqkqtO
  SecretFetcherResourcePro-28cdeF6YISj6 SecretFetcherResourcePro-47Y2tCPerBxz
  SecretFetcherResourcePro-8P7mJf1FBpLC SecretFetcherResourcePro-IHONezWSMHFR
  SecretFetcherResourcePro-IJmqIWZFvfdC SecretFetcherResourcePro-KCdS1Hz3R8wK
  SecretFetcherResourcePro-NVbhdA1DCS8d SecretFetcherResourcePro-Plzs3zgMaVv5
  SecretFetcherResourcePro-bdD88Y8QA3ky SecretFetcherResourcePro-ptBtSeg24LBz
`;
const logGroups = (id: string, appId: string, names: string) =>
  names
    .trim()
    .split(/\s+/)
    .map((suffix): Row => {
      const name = `/aws/lambda/amplify-${appId}-ma-${suffix}`;
      return [`aws_cloudwatch_log_group.${id}-${suffix}`, name, { ...FROZEN, name }];
    });
const serviceRole = (id: string, uuid: string): Row[] => {
  const name = `AmplifySSRLoggingRole-${uuid}`;
  const policy = `AmplifySSRLoggingPolicy-${uuid}`;
  const policyArn = `arn:aws:iam::588497192517:policy/service-role/${policy}`;
  const deployArn = "arn:aws:iam::aws:policy/service-role/AmplifyBackendDeployFullAccess";
  const path = "/service-role/";
  const role = `\${aws_iam_role.${id}.name}`;
  const policy_arn = `\${aws_iam_policy.${id}-logging-policy.arn}`;
  const attachment = "aws_iam_role_policy_attachment";
  return [
    [`aws_iam_role.${id}`, name, { ...FROZEN, name, path, assume_role_policy: NO_ACCESS }],
    [
      `aws_iam_policy.${id}-logging-policy`,
      policyArn,
      { ...FROZEN, name: policy, path, policy: NO_ACCESS },
    ],
    [`${attachment}.${id}-logging`, `${name}/${policyArn}`, { ...FROZEN, role, policy_arn }],
    [
      `${attachment}.${id}-deploy`,
      `${name}/${deployArn}`,
      { ...FROZEN, role, policy_arn: deployArn },
    ],
  ];
};
const APP_LOG_GROUPS = logGroups("testing-federate-gen-2-logs", "d302uycf4eux83", LOG_GROUPS);
const BACKEND: Row[] = [
  ...APP_LOG_GROUPS,
  [
    "aws_cloudformation_stack.testing-federate-gen-2-backend",
    "amplify-d302uycf4eux83-main-branch-8f1aa01ca6",
    {
      ...FROZEN,
      name: "amplify-d302uycf4eux83-main-branch-8f1aa01ca6",
      depends_on: [
        "aws_amplify_branch.testing-federate-gen-2-main",
        ...APP_LOG_GROUPS.map(([address]) => address),
      ],
    },
  ],
  ...serviceRole("testing-federate-gen-2-service-role", "d87ea0cf-5187-4a3f-998e-5f65045fa3f7"),
  ...logGroups("testing-federate-gen-2-old-logs", "d3cg7ykmt7ddo9", OLD_LOG_GROUPS),
  ...serviceRole("testing-federate-gen-2-old-service-role", "26b9f62e-ad26-4c1b-aae7-b9da8fa2beed"),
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

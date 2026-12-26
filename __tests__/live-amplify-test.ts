import { Testing } from "cdktn";
import { targetVersions } from "../cdktf.json";
import { LiveAmplifyStack } from "../stack/live-amplify-stack";

const ROLE = "arn:aws:iam::588497192517:role/service-role/AmplifySSRLoggingRole";

// The backend of lawyer-ai, as rows of Terraform address, import ID and settings. A region is in the
// settings and in the import ID, each written out, so that a mismatch fails.
// depends_on and the references record the order to destroy in: what depends on something goes first.
type Row = [address: string, importId: string, settings: object];
const FROZEN = { lifecycle: { prevent_destroy: true, ignore_changes: "all" } };
const SINGAPORE = { ...FROZEN, region: "ap-southeast-1" };
const VIRGINIA = { ...FROZEN, region: "us-east-1" };
const BUCKET = {
  force_destroy: true,
  lifecycle: { prevent_destroy: true, ignore_changes: ["tags", "tags_all"] },
};
const NO_ACCESS = '{"Version":"2012-10-17","Statement":[]}';
const words = (text: string) => text.trim().split(/\s+/);

const singaporeLogs = (id: string, name: string): Row => [
  `aws_cloudwatch_log_group.lawyer-ai-${id}`,
  `${name}@ap-southeast-1`,
  { ...SINGAPORE, name },
];
const virginiaLogs = (id: string, name: string): Row => [
  `aws_cloudwatch_log_group.lawyer-ai-${id}`,
  `${name}@us-east-1`,
  { ...VIRGINIA, name },
];
const role = (id: string, name: string, settings = {}): Row => [
  `aws_iam_role.lawyer-ai-${id}`,
  name,
  { ...FROZEN, name, path: "/service-role/", assume_role_policy: NO_ACCESS, ...settings },
];
const attachment = (id: string, roleId: string, roleName: string, arn: string): Row => [
  `aws_iam_role_policy_attachment.lawyer-ai-${id}`,
  `${roleName}/${arn}`,
  { ...FROZEN, role: `\${aws_iam_role.lawyer-ai-${roleId}.name}`, policy_arn: arn },
];
const ownPolicy = (id: string, roleId: string, roleName: string, name: string): Row[] => {
  const arn = `arn:aws:iam::588497192517:policy/service-role/${name}`;
  const [address, importId, settings] = attachment(id, roleId, roleName, arn);
  const policy_arn = `\${aws_iam_policy.lawyer-ai-${id}-policy.arn}`;
  return [
    [
      `aws_iam_policy.lawyer-ai-${id}-policy`,
      arn,
      { ...FROZEN, name, path: "/service-role/", policy: NO_ACCESS },
    ],
    [address, importId, { ...settings, policy_arn }],
  ];
};
const serviceRole = (id: string, uuid: string, settings = {}): Row[] => {
  const name = `AmplifySSRLoggingRole-${uuid}`;
  const deployAccess = "arn:aws:iam::aws:policy/service-role/AmplifyBackendDeployFullAccess";
  return [
    role(id, name, settings),
    ...ownPolicy(`${id}-logging`, id, name, `AmplifySSRLoggingPolicy-${uuid}`),
    attachment(`${id}-deploy`, id, name, deployAccess),
  ];
};

const LOG_GROUPS = words(`
  mas-AmplifyBranchLinkerCusto-Rd5eZUGTZ2rv mas-AmplifyBranchLinkerCusto-X2n1pcGL11qI
  mas-CustomCDKBucketDeploymen-aPpBxOehWbdA mas-CustomS3AutoDeleteObject-yQrqAXtgt2EN
  mas-LogRetentionaae0aa3c5b4d-Hlx2gzFEMbc3 mas-RetrieveAndGenerateComma-irIMuACaFgtU
  mas-listknowledgelambdaCB8DA-nZHfn6Eeo5Qu mas-listmodelslambda23D21F88-uaSFA0PPq71E
  mas-testingAuthlambdaB823B42-JJxdYiDKvXX0 mas-testingStreaminglambda77-ABsahmvUxBwW
  mas-CustomCDKBucketDeploymen-9fsI5Nv3KhgJ mas-CustomS3AutoDeleteObject-uTaQCeD62Hfd
  mas-TableManagerCustomProvid-HUadpPypbHQt mas-TableManagerCustomProvid-u3R23HBHC9Jf
  maste-sayhellolambdaEFA46D92-9KvSLKzNj4xw
`);
const OLD_SINGAPORE_LOG_GROUPS = words(`
  ma-AmplifyBranchLinkerCusto-9kNEFUdNkWAc ma-AmplifyBranchLinkerCusto-Zy9vyEqZ7wkW
  ma-CustomCDKBucketDeploymen-bxtUxLqiEIOV ma-CustomS3AutoDeleteObject-HMNGdXo2olYi
  ma-TableManagerCustomProvid-5FZTHK1XDZLI ma-TableManagerCustomProvid-Hm815lL8Vlpk
`);
const OLD_VIRGINIA_LOG_GROUPS = words(`
  ma-AmplifyBranchLinkerCusto-E3nD3YeoksCZ ma-AmplifyBranchLinkerCusto-gQxg7KEbXE1s
  mast-sayhellolambdaEFA46D92-lEZkFDSL57oa
`);
const KNOWLEDGE_BASE_ROLE = "AmazonBedrockExecutionRoleForKnowledgeBase_1bqh5";

const BACKEND: Row[] = [
  // The app.
  [
    "aws_cloudformation_stack.lawyer-ai-backend",
    "amplify-d4wykndjqpzrb-master-branch-8dd14f398b@ap-southeast-1",
    {
      ...SINGAPORE,
      name: "amplify-d4wykndjqpzrb-master-branch-8dd14f398b",
      depends_on: [
        "aws_amplify_branch.lawyer-ai-master",
        "aws_cloudformation_stack.lawyer-ai-cdk-toolkit-ap-southeast-1",
        ...LOG_GROUPS.map((name) => `aws_cloudwatch_log_group.lawyer-ai-logs-${name}`),
      ],
    },
  ],
  ...LOG_GROUPS.map((name) =>
    singaporeLogs(`logs-${name}`, `/aws/lambda/amplify-d4wykndjqpzrb-${name}`),
  ),
  singaporeLogs("hosting-logs", "/aws/amplify/d4wykndjqpzrb"),
  ...serviceRole("service-role", "3b062a82-d0fc-40a6-9ef8-849cf3a6d77c", {
    depends_on: ["aws_cloudwatch_log_group.lawyer-ai-hosting-logs"],
  }),

  // The knowledge base.
  [
    "aws_bedrockagent_data_source.lawyer-ai-knowledge-base-data-source",
    "SQ3LYRLR4P,STZMRPGXQU@us-east-1",
    {
      ...VIRGINIA,
      name: "knowledge-base-quick-start-jf2x7-data-source",
      knowledge_base_id: "${aws_bedrockagent_knowledge_base.lawyer-ai-knowledge-base.id}",
      data_source_configuration: [
        {
          type: "S3",
          s3_configuration: [
            { bucket_arn: "${aws_s3_bucket.lawyer-ai-knowledge-base-bucket.arn}" },
          ],
        },
      ],
    },
  ],
  [
    "aws_bedrockagent_knowledge_base.lawyer-ai-knowledge-base",
    "STZMRPGXQU@us-east-1",
    {
      ...VIRGINIA,
      name: "indonesia-law",
      role_arn: "${aws_iam_role.lawyer-ai-knowledge-base-role.arn}",
      knowledge_base_configuration: [
        {
          type: "VECTOR",
          vector_knowledge_base_configuration: [
            {
              embedding_model_arn:
                "arn:aws:bedrock:us-east-1::foundation-model/cohere.embed-multilingual-v3",
            },
          ],
        },
      ],
      storage_configuration: [
        {
          type: "PINECONE",
          pinecone_configuration: [
            {
              connection_string: "https://placeholder.invalid",
              credentials_secret_arn:
                "${aws_secretsmanager_secret.lawyer-ai-knowledge-base-secret.arn}",
              field_mapping: [{ text_field: "text", metadata_field: "metadata" }],
            },
          ],
        },
      ],
      depends_on: [
        "aws_iam_role_policy_attachment.lawyer-ai-knowledge-base-model",
        "aws_iam_role_policy_attachment.lawyer-ai-knowledge-base-secrets",
        "aws_iam_role_policy_attachment.lawyer-ai-knowledge-base-s3",
        "aws_s3_bucket.lawyer-ai-knowledge-base-bucket",
      ],
    },
  ],
  [
    "aws_s3_bucket.lawyer-ai-knowledge-base-bucket",
    "indonesialaw@us-east-1",
    { ...BUCKET, bucket: "indonesialaw", region: "us-east-1" },
  ],
  [
    "aws_secretsmanager_secret.lawyer-ai-knowledge-base-secret",
    "arn:aws:secretsmanager:us-east-1:588497192517:secret:pinecone-eie1SO@us-east-1",
    {
      name: "pinecone",
      region: "us-east-1",
      recovery_window_in_days: 0,
      lifecycle: {
        prevent_destroy: true,
        ignore_changes: [
          "description",
          "force_overwrite_replica_secret",
          "kms_key_id",
          "tags",
          "tags_all",
        ],
      },
    },
  ],
  role("knowledge-base-role", KNOWLEDGE_BASE_ROLE),
  ...ownPolicy(
    "knowledge-base-model",
    "knowledge-base-role",
    KNOWLEDGE_BASE_ROLE,
    "AmazonBedrockFoundationModelPolicyForKnowledgeBase_1bqh5",
  ),
  ...ownPolicy(
    "knowledge-base-secrets",
    "knowledge-base-role",
    KNOWLEDGE_BASE_ROLE,
    "AmazonBedrockSecretsPolicyForKnowledgeBase_1bqh5",
  ),
  ...ownPolicy(
    "knowledge-base-s3",
    "knowledge-base-role",
    KNOWLEDGE_BASE_ROLE,
    "AmazonBedrockS3PolicyForKnowledgeBase_1bqh5",
  ),

  // Left over from earlier apps.
  singaporeLogs("old-hosting-logs-d1f9iinagxvw0u", "/aws/amplify/d1f9iinagxvw0u"),
  ...OLD_SINGAPORE_LOG_GROUPS.map((name) =>
    singaporeLogs(`old-logs-d1f9iinagxvw0u-${name}`, `/aws/lambda/amplify-d1f9iinagxvw0u-${name}`),
  ),
  virginiaLogs("old-hosting-logs-d3buj6enrwdkkm", "/aws/amplify/d3buj6enrwdkkm"),
  ...OLD_VIRGINIA_LOG_GROUPS.map((name) =>
    virginiaLogs(`old-logs-d3buj6enrwdkkm-${name}`, `/aws/lambda/amplify-d3buj6enrwdkkm-${name}`),
  ),
  ...words(`
    00035d8d-c8c0-465c-bdc2-faef7625f41b cf0b3f61-152b-447d-8862-ed54530918c7
    64e35bb2-ae6e-45e0-b145-4fd99e1fd350 1299f5a8-f1f5-4b44-86ba-ecc2af2935a2
  `).flatMap((uuid) => serviceRole(`old-service-role-${uuid}`, uuid)),

  // The CDK toolkits.
  [
    "aws_cloudformation_stack.lawyer-ai-cdk-toolkit-ap-southeast-1",
    "CDKToolkit@ap-southeast-1",
    {
      ...SINGAPORE,
      name: "CDKToolkit",
      depends_on: ["aws_s3_bucket.lawyer-ai-cdk-assets-ap-southeast-1"],
    },
  ],
  [
    "aws_s3_bucket.lawyer-ai-cdk-assets-ap-southeast-1",
    "cdk-hnb659fds-assets-588497192517-ap-southeast-1@ap-southeast-1",
    {
      ...BUCKET,
      bucket: "cdk-hnb659fds-assets-588497192517-ap-southeast-1",
      region: "ap-southeast-1",
    },
  ],
  [
    "aws_cloudformation_stack.lawyer-ai-cdk-toolkit-us-east-1",
    "CDKToolkit@us-east-1",
    {
      ...VIRGINIA,
      name: "CDKToolkit",
      depends_on: ["aws_s3_bucket.lawyer-ai-cdk-assets-us-east-1"],
    },
  ],
  [
    "aws_s3_bucket.lawyer-ai-cdk-assets-us-east-1",
    "cdk-hnb659fds-assets-588497192517-us-east-1@us-east-1",
    { ...BUCKET, bucket: "cdk-hnb659fds-assets-588497192517-us-east-1", region: "us-east-1" },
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
        "japanese-law-ai": {
          ...github("japanese-law-ai", "4b075641-1d88-4def-8ce0-0878e6483abc"),
          ...spa,
          platform: "WEB_COMPUTE",
          lifecycle,
        },
        "lawyer-ai": {
          ...github("lawyer-ai", "3b062a82-d0fc-40a6-9ef8-849cf3a6d77c"),
          iam_service_role_arn: "${aws_iam_role.lawyer-ai-service-role.arn}",
          ...spa,
          platform: "WEB_COMPUTE",
          ...singapore,
        },
      },
      aws_amplify_branch: {
        "japanese-law-ai-master": {
          ...branch("japanese-law-ai", "master", "Next.js - SSR"),
          lifecycle,
        },
        "lawyer-ai-master": { ...branch("lawyer-ai", "master", "Next.js - SSR"), ...singapore },
      },
    });
  });

  it("imports the existing resources", () => {
    const byAddress = (a: { to: string }, b: { to: string }) => a.to.localeCompare(b.to);
    const expected = [
      { to: "aws_amplify_app.japanese-law-ai", id: "d3f8c2qe75sstx" },
      { to: "aws_amplify_branch.japanese-law-ai-master", id: "d3f8c2qe75sstx/master" },
      { to: "aws_amplify_app.lawyer-ai", id: "d4wykndjqpzrb@ap-southeast-1" },
      { to: "aws_amplify_branch.lawyer-ai-master", id: "d4wykndjqpzrb/master@ap-southeast-1" },
      ...BACKEND.map(([to, id]) => ({ to, id })),
    ];
    expect(imports.sort(byAddress)).toEqual(expected.sort(byAddress));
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

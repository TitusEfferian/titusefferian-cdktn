import { Construct } from "constructs";
import { type TerraformResource, type TerraformResourceLifecycle } from "cdktn";
import { AmplifyApp } from "@cdktn/provider-aws/lib/amplify-app";
import { AmplifyBranch } from "@cdktn/provider-aws/lib/amplify-branch";
import { BedrockagentDataSource } from "@cdktn/provider-aws/lib/bedrockagent-data-source";
import { BedrockagentKnowledgeBase } from "@cdktn/provider-aws/lib/bedrockagent-knowledge-base";
import { CloudformationStack } from "@cdktn/provider-aws/lib/cloudformation-stack";
import { CloudwatchLogGroup } from "@cdktn/provider-aws/lib/cloudwatch-log-group";
import { IamPolicy } from "@cdktn/provider-aws/lib/iam-policy";
import { IamRole } from "@cdktn/provider-aws/lib/iam-role";
import { IamRolePolicyAttachment } from "@cdktn/provider-aws/lib/iam-role-policy-attachment";
import { S3Bucket } from "@cdktn/provider-aws/lib/s3-bucket";
import { SecretsmanagerSecret } from "@cdktn/provider-aws/lib/secretsmanager-secret";
import { ACCOUNT } from "./aws-stack";

const APP = "lawyer-ai";
const SINGAPORE = "ap-southeast-1";
const VIRGINIA = "us-east-1";
const STACK = "amplify-d4wykndjqpzrb-master-branch-8dd14f398b";
const DEPLOY_ACCESS = "arn:aws:iam::aws:policy/service-role/AmplifyBackendDeployFullAccess";

// All start with /aws/lambda/amplify-d4wykndjqpzrb-.
const LOG_GROUPS = `
  mas-AmplifyBranchLinkerCusto-Rd5eZUGTZ2rv
  mas-AmplifyBranchLinkerCusto-X2n1pcGL11qI
  mas-CustomCDKBucketDeploymen-aPpBxOehWbdA
  mas-CustomS3AutoDeleteObject-yQrqAXtgt2EN
  mas-LogRetentionaae0aa3c5b4d-Hlx2gzFEMbc3
  mas-RetrieveAndGenerateComma-irIMuACaFgtU
  mas-listknowledgelambdaCB8DA-nZHfn6Eeo5Qu
  mas-listmodelslambda23D21F88-uaSFA0PPq71E
  mas-testingAuthlambdaB823B42-JJxdYiDKvXX0
  mas-testingStreaminglambda77-ABsahmvUxBwW
  mas-CustomCDKBucketDeploymen-9fsI5Nv3KhgJ
  mas-CustomS3AutoDeleteObject-uTaQCeD62Hfd
  mas-TableManagerCustomProvid-HUadpPypbHQt
  mas-TableManagerCustomProvid-u3R23HBHC9Jf
  maste-sayhellolambdaEFA46D92-9KvSLKzNj4xw
`;

// Left over from earlier apps of the same repo, which no longer exist.
const OLD_APPS = [
  {
    appId: "d1f9iinagxvw0u",
    region: SINGAPORE,
    logGroups: `
      ma-AmplifyBranchLinkerCusto-9kNEFUdNkWAc
      ma-AmplifyBranchLinkerCusto-Zy9vyEqZ7wkW
      ma-CustomCDKBucketDeploymen-bxtUxLqiEIOV
      ma-CustomS3AutoDeleteObject-HMNGdXo2olYi
      ma-TableManagerCustomProvid-5FZTHK1XDZLI
      ma-TableManagerCustomProvid-Hm815lL8Vlpk
    `,
  },
  {
    appId: "d3buj6enrwdkkm",
    region: VIRGINIA,
    logGroups: `
      ma-AmplifyBranchLinkerCusto-E3nD3YeoksCZ
      ma-AmplifyBranchLinkerCusto-gQxg7KEbXE1s
      mast-sayhellolambdaEFA46D92-lEZkFDSL57oa
    `,
  },
];
const OLD_SERVICE_ROLES = [
  "00035d8d-c8c0-465c-bdc2-faef7625f41b",
  "cf0b3f61-152b-447d-8862-ed54530918c7",
  "64e35bb2-ae6e-45e0-b145-4fd99e1fd350",
  "1299f5a8-f1f5-4b44-86ba-ecc2af2935a2",
];

/**
 * Imports the backend of lawyer-ai, so that deleting this code destroys it.
 * The dependencies are there for that: what depends on something is destroyed before it.
 */
export function addLawyerAiBackend(scope: Construct): void {
  const app = scope.node.findChild(APP);
  const branch = scope.node.findChild(`${APP}-master`);
  if (!(app instanceof AmplifyApp && branch instanceof AmplifyBranch)) {
    throw new Error(`${APP} must be an Amplify app with a master branch.`);
  }
  // Required arguments are placeholders where the real value isn't needed: all changes are ignored.
  const lifecycle: TerraformResourceLifecycle = { preventDestroy: true, ignoreChanges: "all" };
  const document = JSON.stringify({ Version: "2012-10-17", Statement: [] });
  const path = "/service-role/"; // Another path would replace the roles and policies.

  const imported = <T extends TerraformResource>(resource: T, importId: string): T => {
    resource.lifecycle ??= lifecycle;
    resource.importFrom(importId);
    return resource;
  };
  const regional = <T extends TerraformResource & { region: string }>(
    region: string,
    resource: T,
    id: string,
  ): T => {
    resource.region = region;
    return imported(resource, `${id}@${region}`);
  };

  const addLogGroup = (region: string, id: string, name: string) =>
    regional(region, new CloudwatchLogGroup(scope, id, { name }), name);
  const addLambdaLogGroups = (region: string, id: string, appId: string, names: string) =>
    names
      .trim()
      .split(/\s+/)
      .map((name) => addLogGroup(region, `${id}-${name}`, `/aws/lambda/amplify-${appId}-${name}`));
  // force_destroy has to be in the state before the bucket can be destroyed with its files.
  const addBucket = (region: string, id: string, bucket: string) =>
    regional(
      region,
      new S3Bucket(scope, id, {
        bucket,
        forceDestroy: true,
        lifecycle: { preventDestroy: true, ignoreChanges: ["tags", "tags_all"] },
      }),
      bucket,
    );

  const addRole = (id: string, name: string, dependsOn?: TerraformResource[]) =>
    imported(new IamRole(scope, id, { name, path, assumeRolePolicy: document, dependsOn }), name);
  // The import ID needs the real ARN, also when policyArn is a reference.
  const attach = (id: string, role: IamRole, policyArn: string, realArn = policyArn) =>
    imported(
      new IamRolePolicyAttachment(scope, id, { role: role.name, policyArn }),
      `${role.nameInput}/${realArn}`,
    );
  const addPolicy = (id: string, role: IamRole, name: string) => {
    const arn = `arn:aws:iam::${ACCOUNT}:policy${path}${name}`;
    const policy = new IamPolicy(scope, `${id}-policy`, { name, path, policy: document });
    return attach(id, role, imported(policy, arn).arn, arn);
  };
  const addServiceRole = (id: string, uuid: string, dependsOn?: TerraformResource[]) => {
    const role = addRole(id, `AmplifySSRLoggingRole-${uuid}`, dependsOn);
    addPolicy(`${id}-logging`, role, `AmplifySSRLoggingPolicy-${uuid}`);
    attach(`${id}-deploy`, role, DEPLOY_ACCESS);
    return role;
  };

  // The app. Without its service role, nothing can write to the hosting logs again.
  const hostingLogs = addLogGroup(SINGAPORE, `${APP}-hosting-logs`, "/aws/amplify/d4wykndjqpzrb");
  const serviceRole = addServiceRole(
    `${APP}-service-role`,
    "3b062a82-d0fc-40a6-9ef8-849cf3a6d77c",
    [hostingLogs],
  );
  app.iamServiceRoleArn = serviceRole.arn;

  // What CDK needs to deploy to a region. Only lawyer-ai used it in these two.
  const addCdkToolkit = (region: string) => {
    const name = "CDKToolkit";
    const bucket = `cdk-hnb659fds-assets-${ACCOUNT}-${region}`;
    // The stack holds the bucket, but keeps it when the stack is deleted.
    const dependsOn = [addBucket(region, `${APP}-cdk-assets-${region}`, bucket)];
    const id = `${APP}-cdk-toolkit-${region}`;
    return regional(region, new CloudformationStack(scope, id, { name, dependsOn }), name);
  };
  const cdkToolkit = addCdkToolkit(SINGAPORE);
  addCdkToolkit(VIRGINIA);

  // Deleting this stack needs a role of the CDK toolkit. It also runs some of its functions once
  // more: one unlinks the stack from the branch, and all would create their log groups again.
  const logGroups = addLambdaLogGroups(SINGAPORE, `${APP}-logs`, "d4wykndjqpzrb", LOG_GROUPS);
  regional(
    SINGAPORE,
    new CloudformationStack(scope, `${APP}-backend`, {
      name: STACK,
      dependsOn: [branch, cdkToolkit, ...logGroups],
    }),
    STACK,
  );

  // The knowledge base, made by hand.
  const id = `${APP}-knowledge-base`;
  const bucket = addBucket(VIRGINIA, `${id}-bucket`, "indonesialaw");
  const secret = regional(
    VIRGINIA,
    new SecretsmanagerSecret(scope, `${id}-secret`, {
      name: "pinecone",
      recoveryWindowInDays: 0, // Has to be in the state before the secret is destroyed.
      lifecycle: {
        preventDestroy: true,
        ignoreChanges: [
          "description",
          "force_overwrite_replica_secret",
          "kms_key_id",
          "tags",
          "tags_all",
        ],
      },
    }),
    `arn:aws:secretsmanager:${VIRGINIA}:${ACCOUNT}:secret:pinecone-eie1SO`,
  );
  const role = addRole(`${id}-role`, "AmazonBedrockExecutionRoleForKnowledgeBase_1bqh5");
  const attachments = [
    addPolicy(`${id}-model`, role, "AmazonBedrockFoundationModelPolicyForKnowledgeBase_1bqh5"),
    addPolicy(`${id}-secrets`, role, "AmazonBedrockSecretsPolicyForKnowledgeBase_1bqh5"),
    addPolicy(`${id}-s3`, role, "AmazonBedrockS3PolicyForKnowledgeBase_1bqh5"),
  ];
  const knowledgeBase = regional(
    VIRGINIA,
    new BedrockagentKnowledgeBase(scope, id, {
      name: "indonesia-law",
      roleArn: role.arn,
      knowledgeBaseConfiguration: [
        {
          type: "VECTOR",
          vectorKnowledgeBaseConfiguration: [
            {
              embeddingModelArn: `arn:aws:bedrock:${VIRGINIA}::foundation-model/cohere.embed-multilingual-v3`,
            },
          ],
        },
      ],
      storageConfiguration: [
        {
          type: "PINECONE",
          pineconeConfiguration: [
            {
              connectionString: "https://placeholder.invalid",
              credentialsSecretArn: secret.arn,
              fieldMapping: [{ textField: "text", metadataField: "metadata" }],
            },
          ],
        },
      ],
      dependsOn: [...attachments, bucket],
    }),
    "STZMRPGXQU",
  );
  // Deleting the data source deletes its vectors, for which Bedrock needs all of the above.
  regional(
    VIRGINIA,
    new BedrockagentDataSource(scope, `${id}-data-source`, {
      name: "knowledge-base-quick-start-jf2x7-data-source",
      knowledgeBaseId: knowledgeBase.id,
      dataSourceConfiguration: [{ type: "S3", s3Configuration: [{ bucketArn: bucket.arn }] }],
    }),
    "SQ3LYRLR4P,STZMRPGXQU",
  );

  for (const { appId, region, logGroups } of OLD_APPS) {
    addLogGroup(region, `${APP}-old-hosting-logs-${appId}`, `/aws/amplify/${appId}`);
    addLambdaLogGroups(region, `${APP}-old-logs-${appId}`, appId, logGroups);
  }
  for (const uuid of OLD_SERVICE_ROLES) addServiceRole(`${APP}-old-service-role-${uuid}`, uuid);
}

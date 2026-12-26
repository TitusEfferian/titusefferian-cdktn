import { Construct } from "constructs";
import { type TerraformResourceLifecycle } from "cdktn";
import { AmplifyApp } from "@cdktn/provider-aws/lib/amplify-app";
import { AmplifyBranch } from "@cdktn/provider-aws/lib/amplify-branch";
import { CloudformationStack } from "@cdktn/provider-aws/lib/cloudformation-stack";
import { CloudwatchLogGroup } from "@cdktn/provider-aws/lib/cloudwatch-log-group";
import { IamPolicy } from "@cdktn/provider-aws/lib/iam-policy";
import { IamRole } from "@cdktn/provider-aws/lib/iam-role";
import { IamRolePolicyAttachment } from "@cdktn/provider-aws/lib/iam-role-policy-attachment";
import { S3Bucket } from "@cdktn/provider-aws/lib/s3-bucket";
import { ACCOUNT } from "./aws-stack";

const JAKARTA = "ap-southeast-3";
const BACKEND = "amplify-d18f52ufthy26x-main-branch-0679d23035";
const CRAWLER_BUCKET = "amplify-d18f52ufthy26x-main--crawlerbucket032e9ede-xacy6d4fmdze";
const BRANCH_LINKER = "/aws/lambda/amplify-d18f52ufthy26x-ma-AmplifyBranchLinkerCusto";
const SERVICE_ROLE_SUFFIX = "8063ea8f-3563-4de1-aadb-57c55d7ea21a";

/**
 * Imports what belongs to the headless-amplify app, so that deleting this code destroys it.
 * The dependencies are there for that: what depends on something is destroyed before it.
 */
export function addHeadlessAmplifyBackend(scope: Construct): void {
  const app = scope.node.findChild("headless-amplify") as AmplifyApp;
  const branch = scope.node.findChild("headless-amplify-main") as AmplifyBranch;
  // Required arguments are placeholders where the real value isn't needed: all changes are ignored.
  const lifecycle: TerraformResourceLifecycle = { preventDestroy: true, ignoreChanges: "all" };
  const document = JSON.stringify({ Version: "2012-10-17", Statement: [] });

  const addLogGroup = (id: string, name: string) => {
    const group = new CloudwatchLogGroup(scope, id, { name, lifecycle });
    group.importFrom(name);
    return group;
  };
  const addRole = (id: string, name: string, path?: string) => {
    const role = new IamRole(scope, id, { name, path, assumeRolePolicy: document, lifecycle });
    role.importFrom(name);
    return role;
  };
  // The import ID needs the real ARN, also when policyArn is a reference.
  const attach = (id: string, role: IamRole, policyArn: string, realArn = policyArn) =>
    new IamRolePolicyAttachment(scope, id, { role: role.name, policyArn, lifecycle }).importFrom(
      `${role.nameInput}/${realArn}`,
    );

  const branchLinkerLogs = [
    addLogGroup("headless-amplify-logs-branch-linker", `${BRANCH_LINKER}-pvKGDtYNb9I6`),
    addLogGroup("headless-amplify-logs-branch-linker-provider", `${BRANCH_LINKER}-3CduqxUIkiKU`),
  ];
  // Deleting this stack runs its Lambda functions once more: they unlink the stack from the
  // branch, and would create their log groups again if those were already gone.
  new CloudformationStack(scope, "headless-amplify-backend", {
    name: BACKEND,
    dependsOn: [branch, ...branchLinkerLogs],
    lifecycle,
  }).importFrom(BACKEND);

  const bucket = new S3Bucket(scope, "headless-amplify-crawler", {
    bucket: CRAWLER_BUCKET,
    region: JAKARTA,
    forceDestroy: true,
    lifecycle: { preventDestroy: true, ignoreChanges: ["tags", "tags_all"] },
  });
  bucket.importFrom(`${CRAWLER_BUCKET}@${JAKARTA}`);
  // This stack holds the bucket, but keeps it when the stack is deleted.
  new CloudformationStack(scope, "headless-amplify-backend-jakarta", {
    name: `${BACKEND}-jakarta`,
    region: JAKARTA,
    dependsOn: [branch, bucket],
    lifecycle,
  }).importFrom(`${BACKEND}-jakarta@${JAKARTA}`);

  // Another path would replace the roles and the policy.
  const path = "/service-role/";
  const serviceRole = addRole(
    "headless-amplify-service-role",
    `AmplifySSRLoggingRole-${SERVICE_ROLE_SUFFIX}`,
    path,
  );
  app.iamServiceRoleArn = serviceRole.arn;

  const loggingPolicyName = `AmplifySSRLoggingPolicy-${SERVICE_ROLE_SUFFIX}`;
  const loggingPolicyArn = `arn:aws:iam::${ACCOUNT}:policy${path}${loggingPolicyName}`;
  const loggingPolicy = new IamPolicy(scope, "headless-amplify-logging-policy", {
    name: loggingPolicyName,
    path,
    policy: document,
    lifecycle,
  });
  loggingPolicy.importFrom(loggingPolicyArn);
  attach("headless-amplify-service-role-logging", serviceRole, loggingPolicy.arn, loggingPolicyArn);
  attach(
    "headless-amplify-service-role-deploy",
    serviceRole,
    "arn:aws:iam::aws:policy/service-role/AmplifyBackendDeployFullAccess",
  );

  // Left over from a deleted Amplify Gen 3 app with the same name.
  for (const [environment, suffix] of [
    ["preview", "1027"],
    ["production", "e8b4"],
  ]) {
    const id = `headless-amplify-gen3-${environment}`;
    const role = addRole(id, `AmplifyGen3Execution-headless-amplify-${environment}-${suffix}`);
    attach(`${id}-power-user`, role, "arn:aws:iam::aws:policy/PowerUserAccess");
  }
  // Not named after the app, but no Gen 3 app is left that uses it.
  attach(
    "amplify-gen3-service-role-policy",
    addRole("amplify-gen3-service-role", "AmplifyGen3ServiceRole", path),
    "arn:aws:iam::aws:policy/service-role/AmplifyGen3ServiceRolePolicy",
  );
  const gen3Logs = "/aws/amplifygen3/headless-amplify";
  addLogGroup("headless-amplify-gen3-logs-build", `${gen3Logs}/build`);
  addLogGroup("headless-amplify-gen3-logs-access", `${gen3Logs}/production/access-logs`);
}

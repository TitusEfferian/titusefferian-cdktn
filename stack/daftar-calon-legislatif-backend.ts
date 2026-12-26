import { Construct } from "constructs";
import { type TerraformResource, type TerraformResourceLifecycle } from "cdktn";
import { CloudformationStack } from "@cdktn/provider-aws/lib/cloudformation-stack";
import { CloudwatchLogGroup } from "@cdktn/provider-aws/lib/cloudwatch-log-group";
import { CognitoIdentityPool } from "@cdktn/provider-aws/lib/cognito-identity-pool";
import { CognitoUserPool } from "@cdktn/provider-aws/lib/cognito-user-pool";
import { IamRole } from "@cdktn/provider-aws/lib/iam-role";
import { IamRolePolicyAttachment } from "@cdktn/provider-aws/lib/iam-role-policy-attachment";
import { LambdaFunction } from "@cdktn/provider-aws/lib/lambda-function";
import { S3Bucket } from "@cdktn/provider-aws/lib/s3-bucket";

const APP = "daftar-calon-legislatif";
const REGION = "ap-southeast-1";
const STACK = "amplify-daftarcalonlegislati-production-134656";
const LOG_GROUPS = [
  { id: "update-roles", name: "amplify-daftarcalonlegisl-UpdateRolesWithIDPFuncti-3miYFASOrszg" },
  {
    id: "update-roles-old",
    name: "amplify-daftarcalonlegisl-UpdateRolesWithIDPFuncti-O3rFwzqrCbvs",
  },
  { id: "pinpoint", name: "amplify-daftarcalonlegislati-prod-PinpointFunction-63gLHS9UDb7b" },
  { id: "pinpoint-old", name: "amplify-daftarcalonlegislati-prod-PinpointFunction-5BWu5V7chFUG" },
];

// What Amplify made for its admin page, outside the stack.
const ADMIN_NAME = "amplify_backend_manager_d1w990lxvmk8je";
const ADMIN_USER_POOL = "ap-southeast-1_NvLsk0eQH";
const ADMIN_IDENTITY_POOL = "ap-southeast-1:545986fe-dd4f-41d9-b1e8-0ac06bcbeeb1";
const LOGIN_SUFFIX = "d50e6d2b";
const LOGIN_FUNCTIONS = [
  "create-auth-challenge",
  "define-auth-challenge",
  "verify-auth-challenge",
  "custom-message",
];

/**
 * Imports the backend of daftar-calon-legislatif, so that deleting this code destroys it.
 * The dependencies are there for that: what depends on something is destroyed before it.
 */
export function addDaftarCalonLegislatifBackend(scope: Construct): void {
  const app = scope.node.findChild(APP) as TerraformResource;
  // Required arguments are placeholders where the real value isn't needed: all changes are ignored.
  const lifecycle: TerraformResourceLifecycle = { preventDestroy: true, ignoreChanges: "all" };

  const imported = <T extends TerraformResource>(resource: T, importId: string): T => {
    resource.lifecycle ??= lifecycle;
    resource.importFrom(importId);
    return resource;
  };
  const regional = <T extends TerraformResource & { region: string }>(
    resource: T,
    id: string,
  ): T => {
    resource.region = REGION;
    return imported(resource, `${id}@${REGION}`);
  };

  const logGroups = LOG_GROUPS.map(({ id, name: functionName }) => {
    const name = `/aws/lambda/${functionName}`;
    return regional(new CloudwatchLogGroup(scope, `${APP}-logs-${id}`, { name }), name);
  });
  // Deleting the stack runs its functions once more, which would create their log groups again if
  // those were already gone.
  const stack = regional(
    new CloudformationStack(scope, `${APP}-backend`, {
      name: STACK,
      dependsOn: [app, ...logGroups],
    }),
    STACK,
  );
  const bucket = `${STACK}-deployment`;
  regional(
    new S3Bucket(scope, `${APP}-deployment`, {
      bucket,
      forceDestroy: true,
      dependsOn: [stack],
      lifecycle: { preventDestroy: true, ignoreChanges: ["tags", "tags_all"] },
    }),
    bucket,
  );

  const addRole = (id: string, name: string) => {
    const assumeRolePolicy = JSON.stringify({ Version: "2012-10-17", Statement: [] });
    const config = { name, assumeRolePolicy, dependsOn: [app] };
    return imported(new IamRole(scope, `${APP}-admin-${id}`, config), name);
  };
  addRole("auth-role", `${ADMIN_USER_POOL}-authRole`);
  addRole("manage-only-role", `${ADMIN_USER_POOL}_Manage-only`);
  const fullAccessRole = addRole("full-access-role", `${ADMIN_USER_POOL}_Full-access`);
  const policyArn = "arn:aws:iam::aws:policy/AdministratorAccess-Amplify";
  imported(
    new IamRolePolicyAttachment(scope, `${APP}-admin-full-access-policy`, {
      role: fullAccessRole.name,
      policyArn,
    }),
    `${fullAccessRole.nameInput}/${policyArn}`,
  );

  const loginRole = addRole("login-role", `amplify-login-lambda-${LOGIN_SUFFIX}`);
  const loginFunctions = LOGIN_FUNCTIONS.map((id) => {
    const functionName = `amplify-login-${id}-${LOGIN_SUFFIX}`;
    return regional(
      new LambdaFunction(scope, `${APP}-admin-${id}`, {
        functionName,
        role: loginRole.arn,
        filename: "placeholder-never-read.zip",
      }),
      functionName,
    );
  });
  regional(
    new CognitoUserPool(scope, `${APP}-admin-user-pool`, {
      name: ADMIN_NAME,
      dependsOn: loginFunctions,
    }),
    ADMIN_USER_POOL,
  );
  regional(
    new CognitoIdentityPool(scope, `${APP}-admin-identity-pool`, {
      identityPoolName: ADMIN_NAME,
      dependsOn: [app],
    }),
    ADMIN_IDENTITY_POOL,
  );
}

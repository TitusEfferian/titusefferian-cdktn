import { Construct } from "constructs";
import { type TerraformResource, type TerraformResourceLifecycle } from "cdktn";
import { AmplifyApp } from "@cdktn/provider-aws/lib/amplify-app";
import { AmplifyBranch } from "@cdktn/provider-aws/lib/amplify-branch";
import { CloudformationStack } from "@cdktn/provider-aws/lib/cloudformation-stack";
import { CloudwatchLogGroup } from "@cdktn/provider-aws/lib/cloudwatch-log-group";
import { IamPolicy } from "@cdktn/provider-aws/lib/iam-policy";
import { IamRole } from "@cdktn/provider-aws/lib/iam-role";
import { IamRolePolicyAttachment } from "@cdktn/provider-aws/lib/iam-role-policy-attachment";
import { ACCOUNT } from "./aws-stack";

const APP = "testing-federate-gen-2";
const STACK = "amplify-d302uycf4eux83-main-branch-8f1aa01ca6";
const DEPLOY_ACCESS = "arn:aws:iam::aws:policy/service-role/AmplifyBackendDeployFullAccess";

// All start with /aws/lambda/amplify-d302uycf4eux83-ma-.
const LOG_GROUPS = `
  AmplifyBranchLinkerCusto-XOnR9sUGpODT
  AmplifyBranchLinkerCusto-grX6Phr4AcLM
  SecretFetcherResourcePro-VzjP2VZjaPmW
  SecretFetcherResourcePro-qtDywixYGC1j
  CustomCDKBucketDeploymen-ieEvfMLFefSL
  CustomS3AutoDeleteObject-JPs0zl5cdvnx
  TableManagerCustomProvid-aPsvzC2oY5xC
  TableManagerCustomProvid-WthSGe4eBjbd
  AmplifyBranchLinkerCusto-Dz6xA8xgCu0d
  AmplifyBranchLinkerCusto-UhQ85vn8QENc
  SecretFetcherResourcePro-cPiSWcr1IOEf
  SecretFetcherResourcePro-yA8iyjRv6HKz
`;

// Left over from an earlier app of the same repo, which no longer exists.
// All start with /aws/lambda/amplify-d3cg7ykmt7ddo9-ma-.
const OLD_LOG_GROUPS = `
  AmplifyBranchLinkerCusto-h9wkEmNiY2OM
  AmplifyBranchLinkerCusto-n5RXKgb4okjd
  CustomCDKBucketDeploymen-hvtsNPdIY7aF
  CustomS3AutoDeleteObject-bbtvYPUhArMK
  TableManagerCustomProvid-E0W0kgyUwA4F
  TableManagerCustomProvid-cXyidSmuMmNM
  SecretFetcherResourcePro-0NsYyZqRVN24
  SecretFetcherResourcePro-0tFq4pLqkqtO
  SecretFetcherResourcePro-28cdeF6YISj6
  SecretFetcherResourcePro-47Y2tCPerBxz
  SecretFetcherResourcePro-8P7mJf1FBpLC
  SecretFetcherResourcePro-IHONezWSMHFR
  SecretFetcherResourcePro-IJmqIWZFvfdC
  SecretFetcherResourcePro-KCdS1Hz3R8wK
  SecretFetcherResourcePro-NVbhdA1DCS8d
  SecretFetcherResourcePro-Plzs3zgMaVv5
  SecretFetcherResourcePro-bdD88Y8QA3ky
  SecretFetcherResourcePro-ptBtSeg24LBz
`;

/**
 * Imports the backend of testing-federate-gen-2, so that deleting this code destroys it.
 * The dependencies are there for that: what depends on something is destroyed before it.
 */
export function addTestingFederateGen2Backend(scope: Construct): void {
  const app = scope.node.findChild(APP);
  const branch = scope.node.findChild(`${APP}-main`);
  if (!(app instanceof AmplifyApp && branch instanceof AmplifyBranch)) {
    throw new Error(`${APP} must be an Amplify app with a main branch.`);
  }
  // Required arguments are placeholders where the real value isn't needed: all changes are ignored.
  const lifecycle: TerraformResourceLifecycle = { preventDestroy: true, ignoreChanges: "all" };
  const document = JSON.stringify({ Version: "2012-10-17", Statement: [] });

  const imported = <T extends TerraformResource>(resource: T, importId: string): T => {
    resource.lifecycle = lifecycle;
    resource.importFrom(importId);
    return resource;
  };

  const addLogGroups = (idPrefix: string, namePrefix: string, names: string) =>
    names
      .trim()
      .split(/\s+/)
      .map((suffix) => {
        const name = `${namePrefix}${suffix}`;
        return imported(new CloudwatchLogGroup(scope, `${idPrefix}${suffix}`, { name }), name);
      });

  const addServiceRole = (id: string, uuid: string): IamRole => {
    const path = "/service-role/"; // Another path would replace the role and the policy.
    const roleName = `AmplifySSRLoggingRole-${uuid}`;
    const role = imported(
      new IamRole(scope, id, { name: roleName, path, assumeRolePolicy: document }),
      roleName,
    );
    const policyName = `AmplifySSRLoggingPolicy-${uuid}`;
    const policyArn = `arn:aws:iam::${ACCOUNT}:policy${path}${policyName}`;
    const policy = imported(
      new IamPolicy(scope, `${id}-logging-policy`, { name: policyName, path, policy: document }),
      policyArn,
    );
    imported(
      new IamRolePolicyAttachment(scope, `${id}-logging`, {
        role: role.name,
        policyArn: policy.arn,
      }),
      `${roleName}/${policyArn}`,
    );
    imported(
      new IamRolePolicyAttachment(scope, `${id}-deploy`, {
        role: role.name,
        policyArn: DEPLOY_ACCESS,
      }),
      `${roleName}/${DEPLOY_ACCESS}`,
    );
    return role;
  };

  const logGroups = addLogGroups(
    `${APP}-logs-`,
    "/aws/lambda/amplify-d302uycf4eux83-ma-",
    LOG_GROUPS,
  );
  // Deleting the stack runs some of its functions once more. One unlinks the stack from the branch,
  // and all would create their log groups again if those were already gone.
  imported(
    new CloudformationStack(scope, `${APP}-backend`, {
      name: STACK,
      dependsOn: [branch, ...logGroups],
    }),
    STACK,
  );
  const serviceRole = addServiceRole(`${APP}-service-role`, "d87ea0cf-5187-4a3f-998e-5f65045fa3f7");
  app.iamServiceRoleArn = serviceRole.arn; // A reference, so that the app is destroyed first.

  addLogGroups(`${APP}-old-logs-`, "/aws/lambda/amplify-d3cg7ykmt7ddo9-ma-", OLD_LOG_GROUPS);
  addServiceRole(`${APP}-old-service-role`, "26b9f62e-ad26-4c1b-aae7-b9da8fa2beed");
}

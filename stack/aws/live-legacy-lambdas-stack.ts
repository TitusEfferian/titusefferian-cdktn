/* eslint-disable sonarjs/constructor-for-side-effects -- constructs register themselves in their scope */
import { Construct } from "constructs";
import { IamRole } from "../../.gen/providers/aws/iam-role";
import { IamRolePolicy } from "../../.gen/providers/aws/iam-role-policy";
import { LambdaFunction } from "../../.gen/providers/aws/lambda-function";
import { ACCOUNT, AwsStack } from "./aws-stack";

const SINGAPORE = "ap-southeast-1";

// The Amplify console made these in 2022 for its login, one set per app. Nothing uses them anymore.
// Each suffix has four functions, which share the role amplify-login-lambda-<suffix>.
const SUFFIXES = [
  "0147a3f9",
  "01968f3d",
  "032a3381",
  "186f313b",
  "26514e94",
  "27f38c0b",
  "2b2edb1e",
  "31040ab5",
  "39601446",
  "44203fc3",
  "44764eb9",
  "4e1372ee",
  "55a42e7c",
  "671dbb34",
  "6fbfb9dc",
  "76bf4c12",
  "7cb5f0b1",
  "7dd5a2a1",
  "8053e4c0",
  "a4535fcc",
  "aebb7b3d",
  "b0ee392d",
  "b4740e23",
  "b4b1f141",
  "b9b85b21",
  "c0d67937",
  "ee42cbd5",
  "f935f597",
  "fd88ebdd",
  "fde90736",
  "ff2b2d37",
];
const KINDS = [
  "define-auth-challenge",
  "create-auth-challenge",
  "custom-message",
  "verify-auth-challenge",
];

// This role is already gone from IAM. Its four functions are still there.
const SUFFIXES_WITHOUT_ROLE = ["aebb7b3d"];

// The only policy of each role. It's in the role itself, so IAM refuses to delete the role while it's there.
const INLINE_POLICY = "Amplify-backend";

// The values below are only there because the arguments are required. Every change is ignored, so the
// real ones stay. If one was applied after all, it could do no harm: the role's policy would allow
// nothing, and the function's update would fail, because this can't be the name of a bucket.
const PLACEHOLDER_TRUST = JSON.stringify({
  Version: "2012-10-17",
  Statement: [
    { Effect: "Allow", Principal: { Service: "lambda.amazonaws.com" }, Action: "sts:AssumeRole" },
  ],
});
const PLACEHOLDER_POLICY = JSON.stringify({
  Version: "2012-10-17",
  Statement: [{ Effect: "Deny", Action: "*", Resource: "*" }],
});
const PLACEHOLDER_CODE = "IGNORED_placeholder";

const lifecycle = { preventDestroy: true, ignoreChanges: "all" as const };

/**
 * Imports the functions and their roles, so that deleting this code destroys them.
 * Step 1 of 3: this deletes nothing. Step 2 removes the resources from this class, and that deploy
 * destroys them. Step 3 deletes the empty stack.
 *
 * The functions are in Singapore, not in the provider's region, so each one sets its own. IAM has no region.
 */
export class LiveLegacyLambdasStack extends AwsStack {
  constructor(scope: Construct, id: string) {
    super(scope, id);

    for (const suffix of SUFFIXES) {
      const roleName = `amplify-login-lambda-${suffix}`;
      let role: IamRole | undefined;

      if (!SUFFIXES_WITHOUT_ROLE.includes(suffix)) {
        role = new IamRole(this, roleName, {
          name: roleName,
          assumeRolePolicy: PLACEHOLDER_TRUST,
          lifecycle,
        });
        role.importFrom(roleName);

        // The reference to the role makes Terraform destroy the policy first.
        // The ID starts with "policy-": an ID may not be another one plus a dash.
        new IamRolePolicy(this, `policy-${roleName}`, {
          name: INLINE_POLICY,
          role: role.name,
          policy: PLACEHOLDER_POLICY,
          lifecycle,
        }).importFrom(`${roleName}:${INLINE_POLICY}`);
      }

      for (const kind of KINDS) {
        const functionName = `amplify-login-${kind}-${suffix}`;
        // The provider wants a source for the code, even for a function that exists: these two are
        // placeholders, and no file is needed. Runtime and handler are left out, because the provider
        // may refuse the old runtimes. No skipDestroy: the function must go when its code here does.
        new LambdaFunction(this, functionName, {
          functionName,
          region: SINGAPORE,
          // The reference makes Terraform destroy the function before its role.
          role: role?.arn ?? `arn:aws:iam::${ACCOUNT}:role/${roleName}`,
          s3Bucket: PLACEHOLDER_CODE,
          s3Key: PLACEHOLDER_CODE,
          lifecycle,
        }).importFrom(`${functionName}@${SINGAPORE}`);
      }
    }
  }
}

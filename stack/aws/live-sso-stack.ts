/* eslint-disable sonarjs/constructor-for-side-effects -- constructs register themselves in their scope */
import { Construct } from "constructs";
import { SsoadminAccountAssignment } from "../../.gen/providers/aws/ssoadmin-account-assignment";
import { SsoadminManagedPolicyAttachment } from "../../.gen/providers/aws/ssoadmin-managed-policy-attachment";
import { SsoadminPermissionSet } from "../../.gen/providers/aws/ssoadmin-permission-set";
import { SsoadminPermissionSetInlinePolicy } from "../../.gen/providers/aws/ssoadmin-permission-set-inline-policy";
import { IamReadOnlyPolicy } from "../../.gen/modules/iam-read-only-policy";
import { ACCOUNT, AwsStack } from "./aws-stack";

export const SSO_INSTANCE_ARN = "arn:aws:sso:::instance/ssoins-77584f0bccdb27d7";
export const SSO_USER_ID = "47147ae8-6011-7037-1beb-8028a3d30990";

const PERMISSION_SETS = [
  {
    id: "administrator-access",
    name: "AdministratorAccess",
    arn: "arn:aws:sso:::permissionSet/ssoins-77584f0bccdb27d7/ps-6d596247ef232d40",
    policyArn: "arn:aws:iam::aws:policy/AdministratorAccess",
  },
  {
    id: "view-only-access",
    name: "ViewOnlyAccess",
    arn: "arn:aws:sso:::permissionSet/ssoins-77584f0bccdb27d7/ps-77580eac667e490a",
    policyArn: "arn:aws:iam::aws:policy/job-function/ViewOnlyAccess",
    readOnlyPolicy: {
      allowedServices: ["amplify", "amplifybackend", "amplifygen3", "amplifyuibuilder"],
      sourceInlinePolicyDocuments: [
        JSON.stringify({
          Version: "2012-10-17",
          Statement: [
            {
              Sid: "AmplifyExportRead",
              Effect: "Allow",
              Action: "amplifyuibuilder:Export*",
              Resource: "*",
            },
            {
              Sid: "AmplifyDenySecrets",
              Effect: "Deny",
              Action: [
                "amplify:GetWebHook",
                "amplify:ListWebHooks",
                "amplifybackend:GetToken",
                "amplifygen3:GetApiKey",
                "amplifygen3:GetSourceUpload",
              ],
              Resource: "*",
            },
          ],
        }),
      ],
    },
  },
];

export class LiveSsoStack extends AwsStack {
  constructor(scope: Construct, id: string) {
    super(scope, id);
    const lifecycle = { preventDestroy: true };

    for (const { id, name, arn, policyArn, readOnlyPolicy } of PERMISSION_SETS) {
      const permissionSet = new SsoadminPermissionSet(this, id, {
        instanceArn: SSO_INSTANCE_ARN,
        name,
        sessionDuration: "PT1H",
        lifecycle,
      });
      const policy = new SsoadminManagedPolicyAttachment(this, `${id}-policy`, {
        instanceArn: SSO_INSTANCE_ARN,
        permissionSetArn: permissionSet.arn,
        managedPolicyArn: policyArn,
        lifecycle,
      });
      const assignment = new SsoadminAccountAssignment(this, `${id}-assignment`, {
        instanceArn: SSO_INSTANCE_ARN,
        permissionSetArn: permissionSet.arn,
        principalType: "USER",
        principalId: SSO_USER_ID,
        targetType: "AWS_ACCOUNT",
        targetId: ACCOUNT,
        lifecycle,
      });
      if (readOnlyPolicy) {
        const readOnly = new IamReadOnlyPolicy(this, `${id}-read-only`, {
          createPolicy: false,
          allowCloudwatchLogsQuery: false,
          allowPredefinedStsActions: false,
          allowWebConsoleServices: false,
          ...readOnlyPolicy,
        });
        new SsoadminPermissionSetInlinePolicy(this, `${id}-inline-policy`, {
          instanceArn: SSO_INSTANCE_ARN,
          permissionSetArn: permissionSet.arn,
          inlinePolicy: readOnly.policyJsonOutput,
          lifecycle,
        });
      }
      permissionSet.importFrom(`${arn},${SSO_INSTANCE_ARN}`);
      policy.importFrom(`${policyArn},${arn},${SSO_INSTANCE_ARN}`);
      assignment.importFrom(`${SSO_USER_ID},USER,${ACCOUNT},AWS_ACCOUNT,${arn},${SSO_INSTANCE_ARN}`);
    }
  }
}

import { Construct } from "constructs";
import { SsoadminAccountAssignment } from "@cdktn/provider-aws/lib/ssoadmin-account-assignment";
import { SsoadminManagedPolicyAttachment } from "@cdktn/provider-aws/lib/ssoadmin-managed-policy-attachment";
import { SsoadminPermissionSet } from "@cdktn/provider-aws/lib/ssoadmin-permission-set";
import { ACCOUNT, AwsStack } from "./aws-stack";

const INSTANCE_ARN = "arn:aws:sso:::instance/ssoins-77584f0bccdb27d7";
const USER_ID = "47147ae8-6011-7037-1beb-8028a3d30990";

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
  },
];

export class LiveSsoStack extends AwsStack {
  constructor(scope: Construct, id: string) {
    super(scope, id);
    const lifecycle = { preventDestroy: true };

    for (const { id, name, arn, policyArn } of PERMISSION_SETS) {
      const permissionSet = new SsoadminPermissionSet(this, id, {
        instanceArn: INSTANCE_ARN,
        name,
        sessionDuration: "PT1H",
        lifecycle,
      });
      const policy = new SsoadminManagedPolicyAttachment(this, `${id}-policy`, {
        instanceArn: INSTANCE_ARN,
        permissionSetArn: permissionSet.arn,
        managedPolicyArn: policyArn,
        lifecycle,
      });
      const assignment = new SsoadminAccountAssignment(this, `${id}-assignment`, {
        instanceArn: INSTANCE_ARN,
        permissionSetArn: permissionSet.arn,
        principalType: "USER",
        principalId: USER_ID,
        targetType: "AWS_ACCOUNT",
        targetId: ACCOUNT,
        lifecycle,
      });
      permissionSet.importFrom(`${arn},${INSTANCE_ARN}`);
      policy.importFrom(`${policyArn},${arn},${INSTANCE_ARN}`);
      assignment.importFrom(`${USER_ID},USER,${ACCOUNT},AWS_ACCOUNT,${arn},${INSTANCE_ARN}`);
    }
  }
}

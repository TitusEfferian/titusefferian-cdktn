import { Construct } from "constructs";
import { SsoadminAccountAssignment } from "@cdktn/provider-aws/lib/ssoadmin-account-assignment";
import { SsoadminManagedPolicyAttachment } from "@cdktn/provider-aws/lib/ssoadmin-managed-policy-attachment";
import { SsoadminPermissionSet } from "@cdktn/provider-aws/lib/ssoadmin-permission-set";
import { SsoadminPermissionSetInlinePolicy } from "@cdktn/provider-aws/lib/ssoadmin-permission-set-inline-policy";
import { ACCOUNT, AwsStack } from "./aws-stack";

const INSTANCE_ARN = "arn:aws:sso:::instance/ssoins-77584f0bccdb27d7";
const USER_ID = "47147ae8-6011-7037-1beb-8028a3d30990";

// Left out on purpose, as they return a credential or a URL that can trigger changes: amplify:GetWebHook,
// amplify:ListWebHooks, amplifybackend:GetToken, amplifygen3:GetApiKey and amplifygen3:GetSourceUpload.
const AMPLIFY_READ_POLICY = {
  Version: "2012-10-17",
  Statement: [
    {
      Sid: "AmplifyHostingRead",
      Effect: "Allow",
      Action: [
        "amplify:GetApp",
        "amplify:GetArtifactUrl",
        "amplify:GetBackendEnvironment",
        "amplify:GetBranch",
        "amplify:GetDomainAssociation",
        "amplify:GetJob",
        "amplify:GetWebACLForResource",
        "amplify:ListApps",
        "amplify:ListArtifacts",
        "amplify:ListBackendEnvironments",
        "amplify:ListBranches",
        "amplify:ListDomainAssociations",
        "amplify:ListJobs",
        "amplify:ListResourcesForWebACL",
        "amplify:ListTagsForResource",
      ],
      Resource: "*",
    },
    {
      Sid: "AmplifyStudioRead",
      Effect: "Allow",
      Action: [
        "amplifybackend:GetBackend",
        "amplifybackend:GetBackendAPI",
        "amplifybackend:GetBackendAPIModels",
        "amplifybackend:GetBackendAuth",
        "amplifybackend:GetBackendJob",
        "amplifybackend:GetBackendStorage",
        "amplifybackend:ListBackendJobs",
        "amplifybackend:ListS3Buckets",
        "amplifyuibuilder:ExportComponents",
        "amplifyuibuilder:ExportForms",
        "amplifyuibuilder:ExportThemes",
        "amplifyuibuilder:GetCodegenJob",
        "amplifyuibuilder:GetComponent",
        "amplifyuibuilder:GetForm",
        "amplifyuibuilder:GetMetadata",
        "amplifyuibuilder:GetTheme",
        "amplifyuibuilder:ListCodegenJobs",
        "amplifyuibuilder:ListComponents",
        "amplifyuibuilder:ListForms",
        "amplifyuibuilder:ListTagsForResource",
        "amplifyuibuilder:ListThemes",
      ],
      Resource: "*",
    },
    {
      Sid: "AmplifyGen3Read",
      Effect: "Allow",
      Action: [
        "amplifygen3:GetAccessControl",
        "amplifygen3:GetAlias",
        "amplifygen3:GetApp",
        "amplifygen3:GetBranch",
        "amplifygen3:GetDeployment",
        "amplifygen3:GetDomainAssociation",
        "amplifygen3:GetDomainConnectUrl",
        "amplifygen3:GetEnvironment",
        "amplifygen3:GetEnvironmentsForNetworkConnector",
        "amplifygen3:GetFile",
        "amplifygen3:GetFolder",
        "amplifygen3:GetIdentityProviderConfig",
        "amplifygen3:GetIntegrationConfiguration",
        "amplifygen3:GetIntegrationConnection",
        "amplifygen3:GetNetworkConnector",
        "amplifygen3:GetRestoreWindow",
        "amplifygen3:GetWebACLForResource",
        "amplifygen3:ListAccessControls",
        "amplifygen3:ListAliases",
        "amplifygen3:ListApiKeys",
        "amplifygen3:ListApps",
        "amplifygen3:ListBranches",
        "amplifygen3:ListDeploymentsForApp",
        "amplifygen3:ListDeploymentsForEnvironment",
        "amplifygen3:ListDomainAssociationsForAccount",
        "amplifygen3:ListDomainAssociationsForApp",
        "amplifygen3:ListEnvironmentVariables",
        "amplifygen3:ListEnvironments",
        "amplifygen3:ListGitBranches",
        "amplifygen3:ListGitConnections",
        "amplifygen3:ListIntegrationConfigurations",
        "amplifygen3:ListIntegrationConnections",
        "amplifygen3:ListIntegrationTypes",
        "amplifygen3:ListNetworkConnectors",
        "amplifygen3:ListPlanViolations",
        "amplifygen3:ListRepositories",
        "amplifygen3:ListResourcesForWebACL",
        "amplifygen3:ListSourceUploads",
        "amplifygen3:ListTagsForResource",
      ],
      Resource: "*",
    },
  ],
};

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
    inlinePolicy: JSON.stringify(AMPLIFY_READ_POLICY),
  },
];

export class LiveSsoStack extends AwsStack {
  constructor(scope: Construct, id: string) {
    super(scope, id);
    const lifecycle = { preventDestroy: true };

    for (const { id, name, arn, policyArn, inlinePolicy } of PERMISSION_SETS) {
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
      if (inlinePolicy) {
        new SsoadminPermissionSetInlinePolicy(this, `${id}-inline-policy`, {
          instanceArn: INSTANCE_ARN,
          permissionSetArn: permissionSet.arn,
          inlinePolicy,
          lifecycle,
        });
      }
      permissionSet.importFrom(`${arn},${INSTANCE_ARN}`);
      policy.importFrom(`${policyArn},${arn},${INSTANCE_ARN}`);
      assignment.importFrom(`${USER_ID},USER,${ACCOUNT},AWS_ACCOUNT,${arn},${INSTANCE_ARN}`);
    }
  }
}

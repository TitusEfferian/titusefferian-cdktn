import { Testing } from "cdktn";
import { targetVersions } from "../cdktf.json";
import { LiveSsoStack } from "../stack/live-sso-stack";

const INSTANCE = "arn:aws:sso:::instance/ssoins-77584f0bccdb27d7";
const ADMIN = "arn:aws:sso:::permissionSet/ssoins-77584f0bccdb27d7/ps-6d596247ef232d40";
const VIEW_ONLY = "arn:aws:sso:::permissionSet/ssoins-77584f0bccdb27d7/ps-77580eac667e490a";
const ADMIN_POLICY = "arn:aws:iam::aws:policy/AdministratorAccess";
const VIEW_ONLY_POLICY = "arn:aws:iam::aws:policy/job-function/ViewOnlyAccess";
const ASSIGNEE = "47147ae8-6011-7037-1beb-8028a3d30990,USER,588497192517,AWS_ACCOUNT";
// Written out here, not imported from the stack, so adding or losing an action fails the test.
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

describe("LiveSsoStack", () => {
  const app = Testing.app({ context: { targetVersions } }); // Testing doesn't read cdktf.json.
  const stack = new LiveSsoStack(app, "live-sso");
  const { resource, import: imports } = JSON.parse(Testing.synth(stack, true));

  // toEqual on the whole object, so an extra setting fails too: it would change AWS.
  // The keys are the Terraform addresses. If one changes, Terraform wants to replace the resource.
  it("manages only the permission sets, their policies and assignments, and protects them", () => {
    const common = { instance_arn: INSTANCE, lifecycle: { prevent_destroy: true } };
    const permissionSet = (name: string) => ({ ...common, name, session_duration: "PT1H" });
    const policy = (set: string, arn: string) => ({
      ...common,
      permission_set_arn: `\${aws_ssoadmin_permission_set.${set}.arn}`,
      managed_policy_arn: arn,
    });
    const assignment = (set: string) => ({
      ...common,
      permission_set_arn: `\${aws_ssoadmin_permission_set.${set}.arn}`,
      principal_type: "USER",
      principal_id: "47147ae8-6011-7037-1beb-8028a3d30990",
      target_type: "AWS_ACCOUNT",
      target_id: "588497192517",
    });

    expect(resource).toEqual({
      aws_ssoadmin_permission_set: {
        "administrator-access": permissionSet("AdministratorAccess"),
        "view-only-access": permissionSet("ViewOnlyAccess"),
      },
      aws_ssoadmin_managed_policy_attachment: {
        "administrator-access-policy": policy("administrator-access", ADMIN_POLICY),
        "view-only-access-policy": policy("view-only-access", VIEW_ONLY_POLICY),
      },
      aws_ssoadmin_permission_set_inline_policy: {
        "view-only-access-inline-policy": {
          ...common,
          permission_set_arn: "${aws_ssoadmin_permission_set.view-only-access.arn}",
          inline_policy: JSON.stringify(AMPLIFY_READ_POLICY),
        },
      },
      aws_ssoadmin_account_assignment: {
        "administrator-access-assignment": assignment("administrator-access"),
        "view-only-access-assignment": assignment("view-only-access"),
      },
    });
  });

  it("imports the existing resources", () => {
    expect(imports).toEqual([
      {
        to: "aws_ssoadmin_permission_set.administrator-access",
        id: `${ADMIN},${INSTANCE}`,
      },
      {
        to: "aws_ssoadmin_managed_policy_attachment.administrator-access-policy",
        id: `${ADMIN_POLICY},${ADMIN},${INSTANCE}`,
      },
      {
        to: "aws_ssoadmin_account_assignment.administrator-access-assignment",
        id: `${ASSIGNEE},${ADMIN},${INSTANCE}`,
      },
      {
        to: "aws_ssoadmin_permission_set.view-only-access",
        id: `${VIEW_ONLY},${INSTANCE}`,
      },
      {
        to: "aws_ssoadmin_managed_policy_attachment.view-only-access-policy",
        id: `${VIEW_ONLY_POLICY},${VIEW_ONLY},${INSTANCE}`,
      },
      {
        to: "aws_ssoadmin_account_assignment.view-only-access-assignment",
        id: `${ASSIGNEE},${VIEW_ONLY},${INSTANCE}`,
      },
    ]);
  });
});

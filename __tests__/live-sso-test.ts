import { Testing } from "cdktn";
import { targetVersions } from "../cdktf.json";
import { LiveSsoStack } from "../stack/aws/live-sso-stack";

const INSTANCE = "arn:aws:sso:::instance/ssoins-77584f0bccdb27d7";
const ADMIN = "arn:aws:sso:::permissionSet/ssoins-77584f0bccdb27d7/ps-6d596247ef232d40";
const VIEW_ONLY = "arn:aws:sso:::permissionSet/ssoins-77584f0bccdb27d7/ps-77580eac667e490a";
const ADMIN_POLICY = "arn:aws:iam::aws:policy/AdministratorAccess";
const VIEW_ONLY_POLICY = "arn:aws:iam::aws:policy/job-function/ViewOnlyAccess";
const ASSIGNEE = "47147ae8-6011-7037-1beb-8028a3d30990,USER,588497192517,AWS_ACCOUNT";

describe("LiveSsoStack", () => {
  const app = Testing.app({ context: { targetVersions } }); // Testing doesn't read cdktf.json.
  const stack = new LiveSsoStack(app, "live-sso");
  const { resource, module, import: imports } = JSON.parse(Testing.synth(stack, true));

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
          inline_policy: "${module.view-only-access-read-only.policy_json}",
        },
      },
      aws_ssoadmin_account_assignment: {
        "administrator-access-assignment": assignment("administrator-access"),
        "view-only-access-assignment": assignment("view-only-access"),
      },
    });
  });

  it("lets only ViewOnlyAccess read Amplify, without the reads that return a secret", () => {
    expect(module).toEqual({
      "view-only-access-read-only": {
        source: "terraform-aws-modules/iam/aws//modules/iam-read-only-policy",
        version: "6.12.0",
        create_policy: false,
        allow_cloudwatch_logs_query: false,
        allow_predefined_sts_actions: false,
        allow_web_console_services: false,
        allowed_services: ["amplify", "amplifybackend", "amplifygen3", "amplifyuibuilder"],
        source_inline_policy_documents: [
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

import { Testing } from "cdktn";
import { targetVersions } from "../cdktf.json";
import { LiveAmplifyStack } from "../stack/live-amplify-stack";

const ROLE = "arn:aws:iam::588497192517:role/service-role/AmplifySSRLoggingRole";

// The backend of daftar-calon-legislatif: Terraform address, import ID and settings.
// depends_on and the references record the order to destroy in: what depends on something goes first.
const FROZEN = { lifecycle: { prevent_destroy: true, ignore_changes: "all" } };
const FROZEN_SINGAPORE = { ...FROZEN, region: "ap-southeast-1" };
const NO_TRUST = '{"Version":"2012-10-17","Statement":[]}';
const LOGIN_FUNCTION = {
  ...FROZEN_SINGAPORE,
  role: "${aws_iam_role.daftar-calon-legislatif-admin-login-role.arn}",
  filename: "placeholder-never-read.zip",
};
const BACKEND: [address: string, importId: string, settings: object][] = [
  [
    "aws_cloudwatch_log_group.daftar-calon-legislatif-logs-update-roles",
    "/aws/lambda/amplify-daftarcalonlegisl-UpdateRolesWithIDPFuncti-3miYFASOrszg@ap-southeast-1",
    {
      ...FROZEN_SINGAPORE,
      name: "/aws/lambda/amplify-daftarcalonlegisl-UpdateRolesWithIDPFuncti-3miYFASOrszg",
    },
  ],
  [
    "aws_cloudwatch_log_group.daftar-calon-legislatif-logs-update-roles-old",
    "/aws/lambda/amplify-daftarcalonlegisl-UpdateRolesWithIDPFuncti-O3rFwzqrCbvs@ap-southeast-1",
    {
      ...FROZEN_SINGAPORE,
      name: "/aws/lambda/amplify-daftarcalonlegisl-UpdateRolesWithIDPFuncti-O3rFwzqrCbvs",
    },
  ],
  [
    "aws_cloudwatch_log_group.daftar-calon-legislatif-logs-pinpoint",
    "/aws/lambda/amplify-daftarcalonlegislati-prod-PinpointFunction-63gLHS9UDb7b@ap-southeast-1",
    {
      ...FROZEN_SINGAPORE,
      name: "/aws/lambda/amplify-daftarcalonlegislati-prod-PinpointFunction-63gLHS9UDb7b",
    },
  ],
  [
    "aws_cloudwatch_log_group.daftar-calon-legislatif-logs-pinpoint-old",
    "/aws/lambda/amplify-daftarcalonlegislati-prod-PinpointFunction-5BWu5V7chFUG@ap-southeast-1",
    {
      ...FROZEN_SINGAPORE,
      name: "/aws/lambda/amplify-daftarcalonlegislati-prod-PinpointFunction-5BWu5V7chFUG",
    },
  ],
  [
    "aws_cloudformation_stack.daftar-calon-legislatif-backend",
    "amplify-daftarcalonlegislati-production-134656@ap-southeast-1",
    {
      ...FROZEN_SINGAPORE,
      name: "amplify-daftarcalonlegislati-production-134656",
      depends_on: [
        "aws_amplify_app.daftar-calon-legislatif",
        "aws_cloudwatch_log_group.daftar-calon-legislatif-logs-update-roles",
        "aws_cloudwatch_log_group.daftar-calon-legislatif-logs-update-roles-old",
        "aws_cloudwatch_log_group.daftar-calon-legislatif-logs-pinpoint",
        "aws_cloudwatch_log_group.daftar-calon-legislatif-logs-pinpoint-old",
      ],
    },
  ],
  [
    "aws_s3_bucket.daftar-calon-legislatif-deployment",
    "amplify-daftarcalonlegislati-production-134656-deployment@ap-southeast-1",
    {
      bucket: "amplify-daftarcalonlegislati-production-134656-deployment",
      region: "ap-southeast-1",
      force_destroy: true,
      lifecycle: { prevent_destroy: true, ignore_changes: ["tags", "tags_all"] },
      depends_on: ["aws_cloudformation_stack.daftar-calon-legislatif-backend"],
    },
  ],
  [
    "aws_iam_role.daftar-calon-legislatif-admin-auth-role",
    "ap-southeast-1_NvLsk0eQH-authRole",
    {
      ...FROZEN,
      name: "ap-southeast-1_NvLsk0eQH-authRole",
      assume_role_policy: NO_TRUST,
      depends_on: ["aws_amplify_app.daftar-calon-legislatif"],
    },
  ],
  [
    "aws_iam_role.daftar-calon-legislatif-admin-manage-only-role",
    "ap-southeast-1_NvLsk0eQH_Manage-only",
    {
      ...FROZEN,
      name: "ap-southeast-1_NvLsk0eQH_Manage-only",
      assume_role_policy: NO_TRUST,
      depends_on: ["aws_amplify_app.daftar-calon-legislatif"],
    },
  ],
  [
    "aws_iam_role.daftar-calon-legislatif-admin-full-access-role",
    "ap-southeast-1_NvLsk0eQH_Full-access",
    {
      ...FROZEN,
      name: "ap-southeast-1_NvLsk0eQH_Full-access",
      assume_role_policy: NO_TRUST,
      depends_on: ["aws_amplify_app.daftar-calon-legislatif"],
    },
  ],
  [
    "aws_iam_role_policy_attachment.daftar-calon-legislatif-admin-full-access-policy",
    "ap-southeast-1_NvLsk0eQH_Full-access/arn:aws:iam::aws:policy/AdministratorAccess-Amplify",
    {
      ...FROZEN,
      role: "${aws_iam_role.daftar-calon-legislatif-admin-full-access-role.name}",
      policy_arn: "arn:aws:iam::aws:policy/AdministratorAccess-Amplify",
    },
  ],
  [
    "aws_iam_role.daftar-calon-legislatif-admin-login-role",
    "amplify-login-lambda-d50e6d2b",
    {
      ...FROZEN,
      name: "amplify-login-lambda-d50e6d2b",
      assume_role_policy: NO_TRUST,
      depends_on: ["aws_amplify_app.daftar-calon-legislatif"],
    },
  ],
  [
    "aws_lambda_function.daftar-calon-legislatif-admin-create-auth-challenge",
    "amplify-login-create-auth-challenge-d50e6d2b@ap-southeast-1",
    { ...LOGIN_FUNCTION, function_name: "amplify-login-create-auth-challenge-d50e6d2b" },
  ],
  [
    "aws_lambda_function.daftar-calon-legislatif-admin-define-auth-challenge",
    "amplify-login-define-auth-challenge-d50e6d2b@ap-southeast-1",
    { ...LOGIN_FUNCTION, function_name: "amplify-login-define-auth-challenge-d50e6d2b" },
  ],
  [
    "aws_lambda_function.daftar-calon-legislatif-admin-verify-auth-challenge",
    "amplify-login-verify-auth-challenge-d50e6d2b@ap-southeast-1",
    { ...LOGIN_FUNCTION, function_name: "amplify-login-verify-auth-challenge-d50e6d2b" },
  ],
  [
    "aws_lambda_function.daftar-calon-legislatif-admin-custom-message",
    "amplify-login-custom-message-d50e6d2b@ap-southeast-1",
    { ...LOGIN_FUNCTION, function_name: "amplify-login-custom-message-d50e6d2b" },
  ],
  [
    "aws_cognito_user_pool.daftar-calon-legislatif-admin-user-pool",
    "ap-southeast-1_NvLsk0eQH@ap-southeast-1",
    {
      ...FROZEN_SINGAPORE,
      name: "amplify_backend_manager_d1w990lxvmk8je",
      depends_on: [
        "aws_lambda_function.daftar-calon-legislatif-admin-create-auth-challenge",
        "aws_lambda_function.daftar-calon-legislatif-admin-define-auth-challenge",
        "aws_lambda_function.daftar-calon-legislatif-admin-verify-auth-challenge",
        "aws_lambda_function.daftar-calon-legislatif-admin-custom-message",
      ],
    },
  ],
  [
    "aws_cognito_identity_pool.daftar-calon-legislatif-admin-identity-pool",
    "ap-southeast-1:545986fe-dd4f-41d9-b1e8-0ac06bcbeeb1@ap-southeast-1",
    {
      ...FROZEN_SINGAPORE,
      identity_pool_name: "amplify_backend_manager_d1w990lxvmk8je",
      depends_on: ["aws_amplify_app.daftar-calon-legislatif"],
    },
  ],
];

describe("LiveAmplifyStack", () => {
  const app = Testing.app({ context: { targetVersions } }); // Testing doesn't read cdktf.json.
  const stack = new LiveAmplifyStack(app, "live-amplify");
  const { resource, import: imports } = JSON.parse(Testing.synth(stack, true));

  // toEqual on the whole object, so an extra setting fails too: it would change AWS.
  // The keys are the Terraform addresses. If one changes, Terraform wants to replace the resource.
  it("manages only these resources, and protects them", () => {
    const lifecycle = { prevent_destroy: true };
    const singapore = { lifecycle, region: "ap-southeast-1" };
    const spa = { custom_rule: [{ source: "/<*>", target: "/index.html", status: "404-200" }] };
    const al2 = { environment_variables: { _CUSTOM_IMAGE: "amplify:al2" } };
    const github = (repo: string, role: string) => ({
      name: repo,
      repository: `https://github.com/TitusEfferian/${repo}`,
      iam_service_role_arn: `${ROLE}-${role}`,
    });
    const branch = (appId: string, name: string, framework: string) => ({
      app_id: `\${aws_amplify_app.${appId}.id}`,
      branch_name: name,
      stage: "PRODUCTION",
      framework,
    });

    const backend: Record<string, Record<string, object>> = {};
    for (const [address, , settings] of BACKEND) {
      const [type, id] = address.split(".");
      (backend[type] ??= {})[id] = settings;
    }

    expect(resource).toEqual({
      ...backend,
      aws_amplify_app: {
        "testing-federate-gen-2": {
          ...github("testing-federate-gen-2", "d87ea0cf-5187-4a3f-998e-5f65045fa3f7"),
          ...spa,
          lifecycle,
        },
        "japanese-law-ai": {
          ...github("japanese-law-ai", "4b075641-1d88-4def-8ce0-0878e6483abc"),
          ...spa,
          platform: "WEB_COMPUTE",
          lifecycle,
        },
        "lawyer-ai": {
          ...github("lawyer-ai", "3b062a82-d0fc-40a6-9ef8-849cf3a6d77c"),
          ...spa,
          platform: "WEB_COMPUTE",
          ...singapore,
        },
        "daftar-calon-legislatif": { name: "daftar-calon-legislatif", ...al2, ...singapore },
      },
      aws_amplify_branch: {
        "testing-federate-gen-2-main": {
          ...branch("testing-federate-gen-2", "main", "Web"),
          lifecycle,
        },
        "japanese-law-ai-master": {
          ...branch("japanese-law-ai", "master", "Next.js - SSR"),
          lifecycle,
        },
        "lawyer-ai-master": { ...branch("lawyer-ai", "master", "Next.js - SSR"), ...singapore },
      },
    });
  });

  it("imports the existing resources", () => {
    expect(imports).toEqual([
      { to: "aws_amplify_app.testing-federate-gen-2", id: "d302uycf4eux83" },
      { to: "aws_amplify_branch.testing-federate-gen-2-main", id: "d302uycf4eux83/main" },
      { to: "aws_amplify_app.japanese-law-ai", id: "d3f8c2qe75sstx" },
      { to: "aws_amplify_branch.japanese-law-ai-master", id: "d3f8c2qe75sstx/master" },
      { to: "aws_amplify_app.lawyer-ai", id: "d4wykndjqpzrb@ap-southeast-1" },
      { to: "aws_amplify_branch.lawyer-ai-master", id: "d4wykndjqpzrb/master@ap-southeast-1" },
      { to: "aws_amplify_app.daftar-calon-legislatif", id: "d1w990lxvmk8je@ap-southeast-1" },
      ...BACKEND.map(([to, id]) => ({ to, id })),
    ]);
  });

  it("has an import for every resource, or Terraform would create it", () => {
    const addresses = Object.entries<object>(resource).flatMap(([type, resources]) =>
      Object.keys(resources).map((id) => `${type}.${id}`),
    );
    expect(imports.map(({ to }: { to: string }) => to).sort()).toEqual(addresses.sort());
  });
});

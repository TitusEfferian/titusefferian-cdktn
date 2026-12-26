import { Testing } from "cdktn";
import { targetVersions } from "../cdktf.json";
import { LiveAmplifyStack } from "../stack/live-amplify-stack";

const IAM = "arn:aws:iam::588497192517";
const ROLE = `${IAM}:role/service-role/AmplifySSRLoggingRole`;

// The backend of headless-amplify.
const BACKEND = "amplify-d18f52ufthy26x-main-branch-0679d23035";
const BUCKET = "amplify-d18f52ufthy26x-main--crawlerbucket032e9ede-xacy6d4fmdze";
const LINKER_LOGS = "/aws/lambda/amplify-d18f52ufthy26x-ma-AmplifyBranchLinkerCusto";
const GEN3_LOGS = "/aws/amplifygen3/headless-amplify";
const SERVICE_ROLE = "AmplifySSRLoggingRole-8063ea8f-3563-4de1-aadb-57c55d7ea21a";
const LOGGING_POLICY = "AmplifySSRLoggingPolicy-8063ea8f-3563-4de1-aadb-57c55d7ea21a";
const PREVIEW_ROLE = "AmplifyGen3Execution-headless-amplify-preview-1027";
const PRODUCTION_ROLE = "AmplifyGen3Execution-headless-amplify-production-e8b4";
const DEPLOY_ACCESS = "arn:aws:iam::aws:policy/service-role/AmplifyBackendDeployFullAccess";
const POWER_USER = "arn:aws:iam::aws:policy/PowerUserAccess";
const GEN3_POLICY = "arn:aws:iam::aws:policy/service-role/AmplifyGen3ServiceRolePolicy";

describe("LiveAmplifyStack", () => {
  const app = Testing.app({ context: { targetVersions } }); // Testing doesn't read cdktf.json.
  const stack = new LiveAmplifyStack(app, "live-amplify");
  const { resource, import: imports } = JSON.parse(Testing.synth(stack, true));

  // toEqual on the whole object, so an extra setting fails too: it would change AWS.
  // The keys are the Terraform addresses. If one changes, Terraform wants to replace the resource.
  it("manages only these resources, and protects them", () => {
    const lifecycle = { prevent_destroy: true };
    const frozen = { lifecycle: { prevent_destroy: true, ignore_changes: "all" } };
    const jakarta = "ap-southeast-3";
    const placeholder = JSON.stringify({ Version: "2012-10-17", Statement: [] });
    const attachment = (role: string, policy_arn: string) => ({
      role: `\${aws_iam_role.${role}.name}`,
      policy_arn,
      ...frozen,
    });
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

    expect(resource).toEqual({
      aws_amplify_app: {
        "headless-amplify": {
          name: "headless-amplify",
          repository: "https://github.com/TitusEfferian/headless-amplify",
          // A reference, so that the app is destroyed before its role.
          iam_service_role_arn: "${aws_iam_role.headless-amplify-service-role.arn}",
          ...spa,
          cache_config: { type: "AMPLIFY_MANAGED_NO_COOKIES" },
          lifecycle,
        },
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
        "headless-amplify-main": { ...branch("headless-amplify", "main", "Web"), lifecycle },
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
      // The dependencies are the order to destroy in: a stack goes before what it depends on.
      aws_cloudformation_stack: {
        "headless-amplify-backend": {
          name: BACKEND,
          depends_on: [
            "aws_amplify_branch.headless-amplify-main",
            "aws_cloudwatch_log_group.headless-amplify-logs-branch-linker",
            "aws_cloudwatch_log_group.headless-amplify-logs-branch-linker-provider",
          ],
          ...frozen,
        },
        "headless-amplify-backend-jakarta": {
          name: `${BACKEND}-jakarta`,
          region: jakarta,
          depends_on: [
            "aws_amplify_branch.headless-amplify-main",
            "aws_s3_bucket.headless-amplify-crawler",
          ],
          ...frozen,
        },
      },
      aws_s3_bucket: {
        "headless-amplify-crawler": {
          bucket: BUCKET,
          region: jakarta,
          force_destroy: true,
          lifecycle: { prevent_destroy: true, ignore_changes: ["tags", "tags_all"] },
        },
      },
      aws_iam_role: {
        "headless-amplify-service-role": {
          name: SERVICE_ROLE,
          path: "/service-role/",
          assume_role_policy: placeholder,
          ...frozen,
        },
        "headless-amplify-gen3-preview": {
          name: PREVIEW_ROLE,
          assume_role_policy: placeholder,
          ...frozen,
        },
        "headless-amplify-gen3-production": {
          name: PRODUCTION_ROLE,
          assume_role_policy: placeholder,
          ...frozen,
        },
        "amplify-gen3-service-role": {
          name: "AmplifyGen3ServiceRole",
          path: "/service-role/",
          assume_role_policy: placeholder,
          ...frozen,
        },
      },
      aws_iam_policy: {
        "headless-amplify-logging-policy": {
          name: LOGGING_POLICY,
          path: "/service-role/",
          policy: placeholder,
          ...frozen,
        },
      },
      aws_iam_role_policy_attachment: {
        "headless-amplify-service-role-logging": attachment(
          "headless-amplify-service-role",
          "${aws_iam_policy.headless-amplify-logging-policy.arn}",
        ),
        "headless-amplify-service-role-deploy": attachment(
          "headless-amplify-service-role",
          DEPLOY_ACCESS,
        ),
        "headless-amplify-gen3-preview-power-user": attachment(
          "headless-amplify-gen3-preview",
          POWER_USER,
        ),
        "headless-amplify-gen3-production-power-user": attachment(
          "headless-amplify-gen3-production",
          POWER_USER,
        ),
        "amplify-gen3-service-role-policy": attachment("amplify-gen3-service-role", GEN3_POLICY),
      },
      aws_cloudwatch_log_group: {
        "headless-amplify-logs-branch-linker": { name: `${LINKER_LOGS}-pvKGDtYNb9I6`, ...frozen },
        "headless-amplify-logs-branch-linker-provider": {
          name: `${LINKER_LOGS}-3CduqxUIkiKU`,
          ...frozen,
        },
        "headless-amplify-gen3-logs-build": { name: `${GEN3_LOGS}/build`, ...frozen },
        "headless-amplify-gen3-logs-access": {
          name: `${GEN3_LOGS}/production/access-logs`,
          ...frozen,
        },
      },
    });
  });

  it("imports the existing resources", () => {
    expect(imports).toEqual([
      { to: "aws_amplify_app.headless-amplify", id: "d18f52ufthy26x" },
      { to: "aws_amplify_branch.headless-amplify-main", id: "d18f52ufthy26x/main" },
      { to: "aws_amplify_app.testing-federate-gen-2", id: "d302uycf4eux83" },
      { to: "aws_amplify_branch.testing-federate-gen-2-main", id: "d302uycf4eux83/main" },
      { to: "aws_amplify_app.japanese-law-ai", id: "d3f8c2qe75sstx" },
      { to: "aws_amplify_branch.japanese-law-ai-master", id: "d3f8c2qe75sstx/master" },
      { to: "aws_amplify_app.lawyer-ai", id: "d4wykndjqpzrb@ap-southeast-1" },
      { to: "aws_amplify_branch.lawyer-ai-master", id: "d4wykndjqpzrb/master@ap-southeast-1" },
      { to: "aws_amplify_app.daftar-calon-legislatif", id: "d1w990lxvmk8je@ap-southeast-1" },
      {
        to: "aws_cloudwatch_log_group.headless-amplify-logs-branch-linker",
        id: `${LINKER_LOGS}-pvKGDtYNb9I6`,
      },
      {
        to: "aws_cloudwatch_log_group.headless-amplify-logs-branch-linker-provider",
        id: `${LINKER_LOGS}-3CduqxUIkiKU`,
      },
      { to: "aws_cloudformation_stack.headless-amplify-backend", id: BACKEND },
      { to: "aws_s3_bucket.headless-amplify-crawler", id: `${BUCKET}@ap-southeast-3` },
      {
        to: "aws_cloudformation_stack.headless-amplify-backend-jakarta",
        id: `${BACKEND}-jakarta@ap-southeast-3`,
      },
      { to: "aws_iam_role.headless-amplify-service-role", id: SERVICE_ROLE },
      {
        to: "aws_iam_policy.headless-amplify-logging-policy",
        id: `${IAM}:policy/service-role/${LOGGING_POLICY}`,
      },
      {
        to: "aws_iam_role_policy_attachment.headless-amplify-service-role-logging",
        id: `${SERVICE_ROLE}/${IAM}:policy/service-role/${LOGGING_POLICY}`,
      },
      {
        to: "aws_iam_role_policy_attachment.headless-amplify-service-role-deploy",
        id: `${SERVICE_ROLE}/${DEPLOY_ACCESS}`,
      },
      { to: "aws_iam_role.headless-amplify-gen3-preview", id: PREVIEW_ROLE },
      {
        to: "aws_iam_role_policy_attachment.headless-amplify-gen3-preview-power-user",
        id: `${PREVIEW_ROLE}/${POWER_USER}`,
      },
      { to: "aws_iam_role.headless-amplify-gen3-production", id: PRODUCTION_ROLE },
      {
        to: "aws_iam_role_policy_attachment.headless-amplify-gen3-production-power-user",
        id: `${PRODUCTION_ROLE}/${POWER_USER}`,
      },
      { to: "aws_iam_role.amplify-gen3-service-role", id: "AmplifyGen3ServiceRole" },
      {
        to: "aws_iam_role_policy_attachment.amplify-gen3-service-role-policy",
        id: `AmplifyGen3ServiceRole/${GEN3_POLICY}`,
      },
      {
        to: "aws_cloudwatch_log_group.headless-amplify-gen3-logs-build",
        id: `${GEN3_LOGS}/build`,
      },
      {
        to: "aws_cloudwatch_log_group.headless-amplify-gen3-logs-access",
        id: `${GEN3_LOGS}/production/access-logs`,
      },
    ]);
  });

  it("has an import for every resource, or Terraform would create it", () => {
    const addresses = Object.entries<object>(resource).flatMap(([type, resources]) =>
      Object.keys(resources).map((id) => `${type}.${id}`),
    );
    expect(imports.map(({ to }: { to: string }) => to).sort()).toEqual(addresses.sort());
  });
});

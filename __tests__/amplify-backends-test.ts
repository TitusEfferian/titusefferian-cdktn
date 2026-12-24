import { Testing } from "cdktn";
import { targetVersions } from "../cdktf.json";
import { LiveAmplifyStack } from "../stack/live-amplify-stack";

const words = (text: string) => text.trim().split(/\s+/);

// Terraform address and import ID. Except for the roles, @ap-southeast-1 comes after the ID.
const IMPORTS = words(`
  aws_cloudformation_stack.amplify-rhychord-production-124455 amplify-rhychord-production-124455
  aws_cloudformation_stack.amplify-rhychord-staging-72149 amplify-rhychord-staging-72149
  aws_cloudformation_stack.amplify-fukunon-production-62840 amplify-fukunon-production-62840
  aws_cognito_user_pool.rhychord-admin-user-pool ap-southeast-1_Hlcp8EbCL
  aws_cognito_user_pool.fukunon-admin-user-pool ap-southeast-1_j1m3DQNQf
  aws_cognito_identity_pool.rhychord-admin-identity-pool ap-southeast-1:ebff3c5a-6f0e-49ac-a7d1-cd95df3e31a1
  aws_cognito_identity_pool.fukunon-admin-identity-pool ap-southeast-1:fe76caef-9c6b-40db-874e-89e5366682c2
  aws_iam_role.rhychord-admin-auth-role ap-southeast-1_Hlcp8EbCL-authRole
  aws_iam_role.rhychord-admin-full-access-role ap-southeast-1_Hlcp8EbCL_Full-access
  aws_iam_role.rhychord-admin-manage-only-role ap-southeast-1_Hlcp8EbCL_Manage-only
  aws_iam_role.rhychord-admin-login-role amplify-login-lambda-7b583239
  aws_iam_role.fukunon-admin-auth-role ap-southeast-1_j1m3DQNQf-authRole
  aws_iam_role.fukunon-admin-full-access-role ap-southeast-1_j1m3DQNQf_Full-access
  aws_iam_role.fukunon-admin-manage-only-role ap-southeast-1_j1m3DQNQf_Manage-only
  aws_iam_role.fukunon-admin-login-role amplify-login-lambda-80aef1b7
  aws_lambda_function.rhychord-admin-create-auth-challenge amplify-login-create-auth-challenge-7b583239
  aws_lambda_function.rhychord-admin-define-auth-challenge amplify-login-define-auth-challenge-7b583239
  aws_lambda_function.rhychord-admin-verify-auth-challenge amplify-login-verify-auth-challenge-7b583239
  aws_lambda_function.rhychord-admin-custom-message amplify-login-custom-message-7b583239
  aws_lambda_function.fukunon-admin-create-auth-challenge amplify-login-create-auth-challenge-80aef1b7
  aws_lambda_function.fukunon-admin-define-auth-challenge amplify-login-define-auth-challenge-80aef1b7
  aws_lambda_function.fukunon-admin-verify-auth-challenge amplify-login-verify-auth-challenge-80aef1b7
  aws_lambda_function.fukunon-admin-custom-message amplify-login-custom-message-80aef1b7
  aws_apigatewayv2_api.fukunon-http-api 0qn16rmrg4
`);
const BUCKETS = words(`
  amplify-rhychord-production-124455-deployment
  rhychord-storage-05a1b203124455-production
  amplify-rhychord-staging-72149-deployment
  amplify-fukunon-production-62840-deployment
  fukunon-storage-14eeef9962840-production
  rhychord-storage-5151911f50806-production
  rhychord-storage-b0428fae72322-production
  amplify-fukunon-dev-03732-deployment
  amplify-fukunon-dev-113951-deployment
  amplify-fukunon-dev-160615-deployment
  amplify-fukunon-dev-161133-deployment
  amplify-fukunon-staging-121303-deployment
  amplify-fukunon-staging-142005-deployment
  fukunon-storage-446f5bda62840-production
  fukunon-storage-a6b289fe62840-production
  fukunon-storage-14eeef9903732-dev
  fukunon-storage-14eeef99113951-dev
  fukunon-storage-14eeef99121303-staging
`);
const LOG_GROUPS = words(`
  amplify-fukunon-dev-03732-HostedUIProvidersCustomR-hIbQVaiqhmlS
  amplify-fukunon-dev-03732-UpdateRolesWithIDPFuncti-2nEM0QKoDMlW
  amplify-fukunon-dev-03732-a-HostedUICustomResource-Kb5ZCIKA34vs
  amplify-fukunon-dev-03732-analyti-PinpointFunction-RbqVE8m1xeHD
  amplify-fukunon-dev-03732-aut-UserPoolClientLambda-QGRQkHtRA3rB
  amplify-fukunon-dev-03732-auth-OAuthCustomResource-xAM6OFDN6kQN
  amplify-fukunon-dev-11395-HostedUIProvidersCustomR-emtk4etCUqVa
  amplify-fukunon-dev-11395-UpdateRolesWithIDPFuncti-tPgnlEDjxpDr
  amplify-fukunon-dev-113951--HostedUICustomResource-DElYl7cuRRWx
  amplify-fukunon-dev-113951-analyt-PinpointFunction-3AaA7htDm6SJ
  amplify-fukunon-dev-113951-au-UserPoolClientLambda-tiyThxJjFisp
  amplify-fukunon-dev-113951-aut-OAuthCustomResource-u3p5ptrH4TSm
  amplify-fukunon-dev-12264-HostedUIProvidersCustomR-CqYxXjNMqmnp
  amplify-fukunon-dev-12264-UpdateRolesWithIDPFuncti-6h5tOszjJ9PJ
  amplify-fukunon-dev-122642--HostedUICustomResource-Do8tY76SpPrd
  amplify-fukunon-dev-122642-au-UserPoolClientLambda-0rcNoF9nOL67
  amplify-fukunon-dev-122642-aut-OAuthCustomResource-BFfhWS5mn8oT
  amplify-fukunon-productio-HostedUIProvidersCustomR-iasIgjkknsXX
  amplify-fukunon-productio-UpdateRolesWithIDPFuncti-8ULyrNWAfokj
  amplify-fukunon-productio-UpdateRolesWithIDPFuncti-ODh4cjtdEShQ
  amplify-fukunon-productio-UpdateRolesWithIDPFuncti-Sz6i1wbN8L1L
  amplify-fukunon-productio-UpdateRolesWithIDPFuncti-vpdioXIKp6Yu
  amplify-fukunon-production--HostedUICustomResource-suwmkal9bs6m
  amplify-fukunon-production-62-UserPoolClientLambda-7M6IMeTnLHo0
  amplify-fukunon-production-62-UserPoolClientLambda-85yUyW9o7Fkz
  amplify-fukunon-production-62-UserPoolClientLambda-WsDRMFc74v3i
  amplify-fukunon-production-62-UserPoolClientLambda-r86C0zZeFKN7
  amplify-fukunon-production-628-OAuthCustomResource-AkOfa2YC5oyc
  amplify-fukunon-production-62840--PinpointFunction-RAzlWJJxnn8x
  amplify-fukunon-staging-1-HostedUIProvidersCustomR-4P3QqOROJ0ml
  amplify-fukunon-staging-1-HostedUIProvidersCustomR-vA2BQ6CHD1RS
  amplify-fukunon-staging-1-UpdateRolesWithIDPFuncti-7EzpQn1XSnbe
  amplify-fukunon-staging-1-UpdateRolesWithIDPFuncti-wnTKpeeViA2f
  amplify-fukunon-staging-121-HostedUICustomResource-RgjcoC7AnWR5
  amplify-fukunon-staging-12130-UserPoolClientLambda-YDRH3eQ1a6dp
  amplify-fukunon-staging-121303-OAuthCustomResource-VlNyXn4uphtv
  amplify-fukunon-staging-121303-an-PinpointFunction-nB4qZEHPU6Js
  amplify-fukunon-staging-150-HostedUICustomResource-NlUWBwrAMqYp
  amplify-fukunon-staging-15054-UserPoolClientLambda-tHoXJMvqd0T6
  amplify-fukunon-staging-150547-OAuthCustomResource-FJ22YyR5aFF9
  amplify-rhychord-producti-HostedUIProvidersCustomR-6y7kws6pPCHX
  amplify-rhychord-producti-HostedUIProvidersCustomR-AO2I3EOhy8MY
  amplify-rhychord-producti-HostedUIProvidersCustomR-KyPiSfv6Ez5l
  amplify-rhychord-producti-HostedUIProvidersCustomR-PvjPpSOJbJ2g
  amplify-rhychord-producti-HostedUIProvidersCustomR-zmox3zPAjwOJ
  amplify-rhychord-producti-UpdateRolesWithIDPFuncti-N6ytB8kNcBDt
  amplify-rhychord-producti-UpdateRolesWithIDPFuncti-QsLS4Gnns1gx
  amplify-rhychord-producti-UpdateRolesWithIDPFuncti-mZc6ORmxSa79
  amplify-rhychord-production-1-UserPoolClientLambda-RvTV6gIcD3bC
  amplify-rhychord-production-12-OAuthCustomResource-R21onPAKm4SQ
  amplify-rhychord-production-12445-PinpointFunction-xBHM7ydcH1UJ
  amplify-rhychord-production-5-UserPoolClientLambda-nh1ULngRWFDh
  amplify-rhychord-production-7-UserPoolClientLambda-IN7qscorCTwB
  amplify-rhychord-production-72322-PinpointFunction-yHPUUMiOZM8J
  amplify-rhychord-production-HostedUICustomResource-43V9jDiRGeOA
  amplify-rhychord-production-HostedUICustomResource-AFA4fBqM37T4
  amplify-rhychord-production-HostedUICustomResource-Ftq18xLjTATW
  amplify-rhychord-production-HostedUICustomResource-KTNbCNNXL6Zu
  amplify-rhychord-production-HostedUICustomResource-usWRtsAJud9J
  fukunonGetMidtransStatus-production
  fukunonGetPaymentMethod-production
  fukunonMidtransWebhook-production
  fukunonTestApi-production
  fukunonTestSecurityApi-production
  fukunonTriggerMidtrans-production
  fukunonb08953f5-production
  rhychordCancelMidtrans-production
  rhychordCheckBiteshipRates-production
  rhychordCheckPaymentStatus-production
  rhychordCheckRates-production
  rhychordCheckRatesFromBranch-production
  rhychordCheckRatesSendingFromBranch-production
  rhychordGetMidtransStatus-production
  rhychordGetPaymentMethod-production
  rhychordTestAppSync-production
  rhychordTestPrivate-production
`);

describe("the Amplify backends", () => {
  const app = Testing.app({ context: { targetVersions } }); // Testing doesn't read cdktf.json.
  const synthesized = Testing.synth(new LiveAmplifyStack(app, "live-amplify"), true);
  const { resource, import: imports } = JSON.parse(synthesized);
  const { aws_amplify_app, aws_amplify_branch, aws_amplify_domain_association, ...backends } =
    resource;
  const { aws_s3_bucket, ...rest } = backends;

  it("imports exactly these resources", () => {
    const expected: Record<string, string> = {};
    for (let i = 0; i < IMPORTS.length; i += 2) {
      const [address, id] = IMPORTS.slice(i, i + 2);
      expected[address] = address.startsWith("aws_iam_role.") ? id : `${id}@ap-southeast-1`;
    }
    for (const name of BUCKETS) expected[`aws_s3_bucket.${name}`] = `${name}@ap-southeast-1`;
    for (const name of LOG_GROUPS) {
      expected[`aws_cloudwatch_log_group.logs-${name}`] = `/aws/lambda/${name}@ap-southeast-1`;
    }

    const actual = imports
      .filter(({ to }: { to: string }) => !to.startsWith("aws_amplify_"))
      .map(({ to, id }: { to: string; id: string }) => [to, id]);
    expect(actual).toHaveLength(118);
    expect(Object.fromEntries(actual)).toEqual(expected);
    // Nothing is without an import: Terraform would create it.
    const addresses = Object.entries<object>(backends).flatMap(([type, resources]) =>
      Object.keys(resources).map((id) => `${type}.${id}`),
    );
    expect(addresses.sort()).toEqual(Object.keys(expected).sort());
  });

  it("changes nothing but force_destroy on the buckets", () => {
    for (const [name, bucket] of Object.entries(aws_s3_bucket)) {
      const { depends_on, ...settings } = bucket as { depends_on?: string[] };
      expect(settings).toEqual({
        bucket: name,
        region: "ap-southeast-1",
        force_destroy: true,
        lifecycle: { prevent_destroy: true, ignore_changes: ["tags", "tags_all"] },
      });
    }
    for (const { lifecycle } of Object.values<object>(rest).flatMap(
      (resources): { lifecycle?: object }[] => Object.values(resources),
    )) {
      expect(lifecycle).toEqual({ prevent_destroy: true, ignore_changes: "all" });
    }
  });

  it("sets nothing on the CloudFormation stacks, and records the order to destroy in", () => {
    const stack = (name: string, app: string) => ({
      name,
      region: "ap-southeast-1",
      depends_on: [`aws_amplify_app.${app}`],
      lifecycle: { prevent_destroy: true, ignore_changes: "all" },
    });
    expect(backends.aws_cloudformation_stack).toEqual({
      "amplify-rhychord-production-124455": stack("amplify-rhychord-production-124455", "rhychord"),
      "amplify-rhychord-staging-72149": stack("amplify-rhychord-staging-72149", "rhychord"),
      "amplify-fukunon-production-62840": stack("amplify-fukunon-production-62840", "fukunon"),
    });

    const bucketStacks = Object.entries<{ depends_on?: string[] }>(aws_s3_bucket)
      .filter(([, { depends_on }]) => depends_on)
      .map(([name, { depends_on }]) => [name, depends_on]);
    expect(Object.fromEntries(bucketStacks)).toEqual({
      "amplify-rhychord-production-124455-deployment": [
        "aws_cloudformation_stack.amplify-rhychord-production-124455",
      ],
      "rhychord-storage-05a1b203124455-production": [
        "aws_cloudformation_stack.amplify-rhychord-production-124455",
      ],
      "amplify-rhychord-staging-72149-deployment": [
        "aws_cloudformation_stack.amplify-rhychord-staging-72149",
      ],
      "amplify-fukunon-production-62840-deployment": [
        "aws_cloudformation_stack.amplify-fukunon-production-62840",
      ],
      "fukunon-storage-14eeef9962840-production": [
        "aws_cloudformation_stack.amplify-fukunon-production-62840",
      ],
    });

    for (const app of ["rhychord", "fukunon"]) {
      const functions = [
        "create-auth-challenge",
        "define-auth-challenge",
        "verify-auth-challenge",
        "custom-message",
      ].map((name) => `${app}-admin-${name}`);
      expect(backends.aws_cognito_user_pool[`${app}-admin-user-pool`].depends_on).toEqual(
        functions.map((name) => `aws_lambda_function.${name}`),
      );
      for (const name of functions) {
        expect(backends.aws_lambda_function[name].role).toBe(
          `\${aws_iam_role.${app}-admin-login-role.arn}`,
        );
      }
    }
  });

  it("leaves daftar-calon-legislatif's backend and the Terraform state alone", () => {
    const { "daftar-calon-legislatif": _app, ...otherApps } = aws_amplify_app;
    const others = JSON.stringify([
      otherApps,
      backends,
      imports.filter(({ to }: { to: string }) => to !== "aws_amplify_app.daftar-calon-legislatif"),
    ]);
    expect(others).not.toMatch(
      /daftar|d1w990lxvmk8je|CDWbnR0qY|NvLsk0eQH|d50e6d2b|titusefferian-tfstate/i,
    );
  });
});

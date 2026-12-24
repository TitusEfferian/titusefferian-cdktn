import { Construct } from "constructs";
import { type TerraformResource, type TerraformResourceLifecycle } from "cdktn";
import { Apigatewayv2Api } from "@cdktn/provider-aws/lib/apigatewayv2-api";
import { CloudformationStack } from "@cdktn/provider-aws/lib/cloudformation-stack";
import { CloudwatchLogGroup } from "@cdktn/provider-aws/lib/cloudwatch-log-group";
import { CognitoIdentityPool } from "@cdktn/provider-aws/lib/cognito-identity-pool";
import { CognitoUserPool } from "@cdktn/provider-aws/lib/cognito-user-pool";
import { IamRole } from "@cdktn/provider-aws/lib/iam-role";
import { LambdaFunction } from "@cdktn/provider-aws/lib/lambda-function";
import { S3Bucket } from "@cdktn/provider-aws/lib/s3-bucket";

const region = "ap-southeast-1";

const STACKS = [
  {
    name: "amplify-rhychord-production-124455",
    app: "rhychord",
    buckets: [
      "amplify-rhychord-production-124455-deployment",
      "rhychord-storage-05a1b203124455-production",
    ],
  },
  {
    name: "amplify-rhychord-staging-72149",
    app: "rhychord",
    buckets: ["amplify-rhychord-staging-72149-deployment"],
  },
  {
    name: "amplify-fukunon-production-62840",
    app: "fukunon",
    buckets: [
      "amplify-fukunon-production-62840-deployment",
      "fukunon-storage-14eeef9962840-production",
    ],
  },
];

const LOOSE_BUCKETS = [
  "rhychord-storage-5151911f50806-production",
  "rhychord-storage-b0428fae72322-production",
  "amplify-fukunon-dev-03732-deployment",
  "amplify-fukunon-dev-113951-deployment",
  "amplify-fukunon-dev-160615-deployment",
  "amplify-fukunon-dev-161133-deployment",
  "amplify-fukunon-staging-121303-deployment",
  "amplify-fukunon-staging-142005-deployment",
  "fukunon-storage-446f5bda62840-production",
  "fukunon-storage-a6b289fe62840-production",
  "fukunon-storage-14eeef9903732-dev",
  "fukunon-storage-14eeef99113951-dev",
  "fukunon-storage-14eeef99121303-staging",
];

// What Amplify made for its admin page, outside the stacks above.
const ADMINS = [
  {
    app: "rhychord",
    appId: "d1jncqlk5uhh6j",
    userPoolId: "ap-southeast-1_Hlcp8EbCL",
    identityPoolId: "ap-southeast-1:ebff3c5a-6f0e-49ac-a7d1-cd95df3e31a1",
    suffix: "7b583239",
  },
  {
    app: "fukunon",
    appId: "d3n1httysyqoz7",
    userPoolId: "ap-southeast-1_j1m3DQNQf",
    identityPoolId: "ap-southeast-1:fe76caef-9c6b-40db-874e-89e5366682c2",
    suffix: "80aef1b7",
  },
];
const LOGIN_FUNCTIONS = [
  "create-auth-challenge",
  "define-auth-challenge",
  "verify-auth-challenge",
  "custom-message",
];

// All start with /aws/lambda/.
const LOG_GROUPS = `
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
`;

/**
 * Imports the backends of rhychord and Fukunon, so that deleting this code destroys them.
 * Each dependsOn is there for that: what depends on something is destroyed before it.
 */
export function addAmplifyBackends(scope: Construct): void {
  const existing = (id: string) => scope.node.findChild(id) as TerraformResource;
  // Required arguments are placeholders where the real value isn't needed: all changes are ignored.
  const lifecycle: TerraformResourceLifecycle = { preventDestroy: true, ignoreChanges: "all" };

  const addBucket = (bucket: string, dependsOn?: TerraformResource[]) =>
    new S3Bucket(scope, bucket, {
      bucket,
      region,
      forceDestroy: true,
      dependsOn,
      lifecycle: { preventDestroy: true, ignoreChanges: ["tags", "tags_all"] },
    }).importFrom(`${bucket}@${region}`);

  for (const { name, app, buckets } of STACKS) {
    const dependsOn = [existing(app)];
    const stack = new CloudformationStack(scope, name, { name, region, dependsOn, lifecycle });
    stack.importFrom(`${name}@${region}`);
    for (const bucket of buckets) addBucket(bucket, [stack]);
    if (app === "fukunon") existing("fukunon-domain").addDependsOn(stack);
  }
  for (const bucket of LOOSE_BUCKETS) addBucket(bucket);

  for (const { app, appId, userPoolId, identityPoolId, suffix } of ADMINS) {
    const addRole = (id: string, name: string) => {
      const assumeRolePolicy = JSON.stringify({ Version: "2012-10-17", Statement: [] });
      const role = new IamRole(scope, `${app}-admin-${id}`, { name, assumeRolePolicy, lifecycle });
      role.importFrom(name);
      return role;
    };
    addRole("auth-role", `${userPoolId}-authRole`);
    addRole("full-access-role", `${userPoolId}_Full-access`);
    addRole("manage-only-role", `${userPoolId}_Manage-only`);
    const loginRole = addRole("login-role", `amplify-login-lambda-${suffix}`);

    const functions = LOGIN_FUNCTIONS.map((id) => {
      const functionName = `amplify-login-${id}-${suffix}`;
      const login = new LambdaFunction(scope, `${app}-admin-${id}`, {
        functionName,
        region,
        role: loginRole.arn,
        filename: "placeholder-never-read.zip",
        lifecycle,
      });
      login.importFrom(`${functionName}@${region}`);
      return login;
    });

    const name = `amplify_backend_manager_${appId}`;
    new CognitoUserPool(scope, `${app}-admin-user-pool`, {
      name,
      region,
      dependsOn: functions,
      lifecycle,
    }).importFrom(`${userPoolId}@${region}`);
    new CognitoIdentityPool(scope, `${app}-admin-identity-pool`, {
      identityPoolName: name,
      region,
      lifecycle,
    }).importFrom(`${identityPoolId}@${region}`);
  }

  new Apigatewayv2Api(scope, "fukunon-http-api", {
    name: "fukunonb08953f5-production-API",
    protocolType: "HTTP",
    region,
    lifecycle,
  }).importFrom(`0qn16rmrg4@${region}`);

  for (const group of LOG_GROUPS.trim().split(/\s+/)) {
    const name = `/aws/lambda/${group}`;
    new CloudwatchLogGroup(scope, `logs-${group}`, { name, region, lifecycle }).importFrom(
      `${name}@${region}`,
    );
  }
}

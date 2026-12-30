/* eslint-disable sonarjs/constructor-for-side-effects -- constructs register themselves in their scope */
import { Construct } from "constructs";
import { IamOpenidConnectProvider } from "../../.gen/providers/aws/iam-openid-connect-provider";
import { IamRole } from "../../.gen/modules/iam-role";
import { S3Bucket } from "../../.gen/modules/s3-bucket";
import { AwsStack, STATE_BUCKET } from "./aws-stack";

const REPO = "repo:TitusEfferian@27436728/titusefferian-cdktn@1505552541";

// Deployed by you, never by CI.
export class BackboneStack extends AwsStack {
  constructor(scope: Construct, id: string) {
    super(scope, id);
    new S3Bucket(this, "state-bucket", {
      bucket: STATE_BUCKET,
      versioning: { enabled: "true" },
      attachDenyInsecureTransportPolicy: true,
    });
    // Not the iam-oidc-provider module: it stores the fingerprint of GitHub's certificate, so
    // plans would show a change here every time GitHub renews it. AWS doesn't need it.
    const github = new IamOpenidConnectProvider(this, "github-oidc", {
      url: "https://token.actions.githubusercontent.com",
      clientIdList: ["sts.amazonaws.com"],
    });
    new IamRole(this, "ci-deploy", {
      name: "ci-deploy",
      useNamePrefix: false,
      enableGithubOidc: true,
      oidcSubjects: [`${REPO}:ref:refs/heads/main`],
      policies: { Admin: "arn:aws:iam::aws:policy/AdministratorAccess" },
      dependsOn: [github],
    });
    new IamRole(this, "ci-plan", {
      name: "ci-plan",
      useNamePrefix: false,
      enableGithubOidc: true,
      oidcSubjects: [`${REPO}:pull_request`, `${REPO}:ref:refs/heads/main`],
      policies: { ReadOnly: "arn:aws:iam::aws:policy/ReadOnlyAccess" },
      createInlinePolicy: true,
      inlinePolicyPermissions: {
        StateLock: {
          actions: ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"],
          resources: [`arn:aws:s3:::${STATE_BUCKET}/*.tflock`],
        },
      },
      dependsOn: [github],
    });
  }
}

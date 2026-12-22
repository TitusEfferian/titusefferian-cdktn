import { App, S3Backend, TerraformStack } from "cdktn";
import { Construct } from "constructs";
import { EbsEncryptionByDefault } from "@cdktn/provider-aws/lib/ebs-encryption-by-default";
import { IamOpenidConnectProvider } from "@cdktn/provider-aws/lib/iam-openid-connect-provider";
import { AwsProvider } from "@cdktn/provider-aws/lib/provider";
import { IamRole } from "./.gen/modules/iam-role";
import { S3Bucket } from "./.gen/modules/s3-bucket";

const ACCOUNT = "588497192517";
const REGION = "ap-northeast-1";
const STATE_BUCKET = `titusefferian-tfstate-${ACCOUNT}`;
const REPO = "repo:TitusEfferian@27436728/titusefferian-cdktn@1505552541";

class AwsStack extends TerraformStack {
  constructor(scope: Construct, id: string) {
    super(scope, id);
    new AwsProvider(this, "aws", { region: REGION, allowedAccountIds: [ACCOUNT] });
    // The backbone stack creates the very bucket that will hold its state, so its first
    // deploy runs with BOOTSTRAP=1 and keeps the state on this machine.
    if (!process.env.BOOTSTRAP) {
      new S3Backend(this, {
        bucket: STATE_BUCKET,
        key: `${id}/terraform.tfstate`,
        region: REGION,
        encrypt: true,
        useLockfile: true,
      });
    }
  }
}

// Deployed by you, never by CI.
class BackboneStack extends AwsStack {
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

// Deployed by CI on every merge.
class LiveAccountStack extends AwsStack {
  constructor(scope: Construct, id: string) {
    super(scope, id);
    new EbsEncryptionByDefault(this, "ebs-encryption", { enabled: true });
  }
}

const app = new App();
new BackboneStack(app, "backbone");
new LiveAccountStack(app, "live-account");
app.synth();

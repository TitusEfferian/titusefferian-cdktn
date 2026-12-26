import { S3Backend, TerraformStack } from "cdktn";
import { Construct } from "constructs";
import { AwsProvider } from "@cdktn/provider-aws/lib/provider";

export const ACCOUNT = "588497192517";
export const REGION = "ap-northeast-1";
export const DNS_ZONE_ID = "Z0915032XZOAG0XGWHL5"; // titusefferian.dev
export const STATE_BUCKET = `titusefferian-tfstate-${ACCOUNT}`;

export class AwsStack extends TerraformStack {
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

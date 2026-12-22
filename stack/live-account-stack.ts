import { Construct } from "constructs";
import { EbsEncryptionByDefault } from "@cdktn/provider-aws/lib/ebs-encryption-by-default";
import { AwsStack } from "./aws-stack";

// Deployed by CI on every merge.
export class LiveAccountStack extends AwsStack {
  constructor(scope: Construct, id: string) {
    super(scope, id);
    new EbsEncryptionByDefault(this, "ebs-encryption", { enabled: true });
  }
}

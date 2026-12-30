/* eslint-disable sonarjs/constructor-for-side-effects -- constructs register themselves in their scope */
import { TerraformStack } from "cdktn";
import { Construct } from "constructs";
import { AwsProvider } from "../../.gen/providers/aws/provider";
import { ACCOUNT, addStateBackend, REGION } from "../../utils/state-backend";

export { ACCOUNT, REGION, STATE_BUCKET } from "../../utils/state-backend";
export const DNS_ZONE_ID = "Z0915032XZOAG0XGWHL5";

export class AwsStack extends TerraformStack {
  constructor(scope: Construct, id: string) {
    super(scope, id);
    new AwsProvider(this, "aws", { region: REGION, allowedAccountIds: [ACCOUNT] });
    addStateBackend(this);
  }
}

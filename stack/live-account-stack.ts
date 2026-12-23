import { Construct } from "constructs";
import { SqsQueue } from "@cdktn/provider-aws/lib/sqs-queue";
import { AwsStack } from "./aws-stack";

// Deployed by CI on every merge.
export class LiveAccountStack extends AwsStack {
  constructor(scope: Construct, id: string) {
    super(scope, id);
    new SqsQueue(this, "hello-world", { name: "hello-world", sqsManagedSseEnabled: true });
  }
}

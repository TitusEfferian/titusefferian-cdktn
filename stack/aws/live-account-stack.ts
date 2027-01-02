/* eslint-disable sonarjs/constructor-for-side-effects -- constructs register themselves in their scope */
import { Construct } from "constructs";
import { BudgetsBudget } from "../../.gen/providers/aws/budgets-budget";
import { SqsQueue } from "../../.gen/providers/aws/sqs-queue";
import { AwsStack } from "./aws-stack";

// Deployed by CI on every merge.
export class LiveAccountStack extends AwsStack {
  constructor(scope: Construct, id: string) {
    super(scope, id);
    new SqsQueue(this, "hello-world", { name: "hello-world", sqsManagedSseEnabled: true });

    // Sends an email when the month's actual cost of the whole account passes 100 USD.
    // This repo is public, and so is the address.
    new BudgetsBudget(this, "monthly-budget", {
      name: "account-monthly-cost",
      budgetType: "COST",
      timeUnit: "MONTHLY",
      limitAmount: "100",
      limitUnit: "USD",
      // Credits and refunds are negative amounts. Counting them could keep the total under the limit,
      // so that the alert never fires.
      costTypes: { includeCredit: false, includeRefund: false },
      notification: [
        {
          comparisonOperator: "GREATER_THAN",
          notificationType: "ACTUAL",
          threshold: 100,
          thresholdType: "PERCENTAGE",
          subscriberEmailAddresses: ["tituseff@gmail.com"],
        },
      ],
    });
  }
}

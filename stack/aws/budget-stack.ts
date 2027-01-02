/* eslint-disable sonarjs/constructor-for-side-effects -- constructs register themselves in their scope */
import { Construct } from "constructs";
import { BudgetsBudget } from "../../.gen/providers/aws/budgets-budget";
import { AwsStack } from "./aws-stack";

export class BudgetStack extends AwsStack {
  constructor(scope: Construct, id: string) {
    super(scope, id);

    new BudgetsBudget(this, "monthly-budget", {
      name: "account-monthly-cost",
      budgetType: "COST",
      timeUnit: "MONTHLY",
      limitAmount: "100",
      limitUnit: "USD",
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

import { Testing } from "cdktn";
import { targetVersions } from "../cdktf.json";
import { LiveBudgetStack } from "../stack/aws/live-budget-stack";

describe("LiveBudgetStack", () => {
  const app = Testing.app({ context: { targetVersions } }); // Testing doesn't read cdktf.json.
  const stack = new LiveBudgetStack(app, "live-budget");
  const { resource, module, import: imports } = JSON.parse(Testing.synth(stack, true));

  // toEqual on the whole object, so an extra resource or setting fails too: it would change AWS.
  // The keys are the Terraform addresses. If one changes, Terraform wants to replace the resource.
  // The bindings take any string for these values, so only this test catches a typo.
  it("emails the owner when the month's actual cost of the whole account passes 100 USD", () => {
    expect(resource).toEqual({
      aws_budgets_budget: {
        "monthly-budget": {
          name: "account-monthly-cost",
          budget_type: "COST",
          time_unit: "MONTHLY",
          limit_amount: "100",
          limit_unit: "USD",
          cost_types: { include_credit: false, include_refund: false },
          notification: [
            {
              comparison_operator: "GREATER_THAN",
              notification_type: "ACTUAL",
              threshold: 100,
              threshold_type: "PERCENTAGE",
              subscriber_email_addresses: ["tituseff@gmail.com"],
            },
          ],
        },
      },
    });
  });

  it("uses no modules and imports nothing", () => {
    expect(module).toBeUndefined();
    expect(imports).toBeUndefined();
  });
});

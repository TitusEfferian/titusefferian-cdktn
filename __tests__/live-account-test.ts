import { Testing } from "cdktn";
import { targetVersions } from "../cdktf.json";
import { LiveAccountStack } from "../stack/aws/live-account-stack";

describe("LiveAccountStack", () => {
  const app = Testing.app({ context: { targetVersions } }); // Testing doesn't read cdktf.json.
  const stack = new LiveAccountStack(app, "live-account");
  const { resource, module, import: imports } = JSON.parse(Testing.synth(stack, true));

  // toEqual on the whole object, so an extra setting fails too: it would change AWS.
  // The keys are the Terraform addresses. If one changes, Terraform wants to replace the resource.
  it("manages only the queue and the budget", () => {
    expect(Object.keys(resource).sort()).toEqual(["aws_budgets_budget", "aws_sqs_queue"]);
    expect(resource.aws_sqs_queue).toEqual({
      "hello-world": { name: "hello-world", sqs_managed_sse_enabled: true },
    });
    expect(module).toBeUndefined();
    expect(imports).toBeUndefined();
  });

  // The bindings take any string for these values, so only this test catches a typo.
  it("emails the owner when the month's actual cost of the whole account passes 100 USD", () => {
    expect(resource.aws_budgets_budget).toEqual({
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
    });
  });
});

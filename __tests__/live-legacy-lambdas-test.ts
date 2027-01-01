import { Testing } from "cdktn";
import { targetVersions } from "../cdktf.json";
import { LiveLegacyLambdasStack } from "../stack/aws/live-legacy-lambdas-stack";

describe("LiveLegacyLambdasStack", () => {
  const app = Testing.app({ context: { targetVersions } }); // Testing doesn't read cdktf.json.
  const stack = new LiveLegacyLambdasStack(app, "live-legacy-lambdas");
  const { provider, terraform, ...others } = JSON.parse(Testing.synth(stack, true));

  // Without their code, the deploy destroys the resources that are in the state.
  it("has no functions, roles or policies left", () => {
    expect(others.resource?.aws_lambda_function).toBeUndefined();
    expect(others.resource?.aws_iam_role).toBeUndefined();
    expect(others.resource?.aws_iam_role_policy).toBeUndefined();
  });

  // An import block for a resource without code fails the plan.
  // A removed block would take the resources out of the state and leave them in AWS.
  it("has no resources, imports or other blocks", () => {
    expect(Object.keys(others)).toEqual([]);
  });

  // Terraform needs the provider to destroy what is in the state.
  it("keeps the provider, for this account only", () => {
    expect(provider).toEqual({
      aws: [{ region: "ap-northeast-1", allowed_account_ids: ["588497192517"] }],
    });
  });

  // With another key, Terraform would find an empty state, and the resources would stay in AWS.
  it("keeps its state where the resources are recorded", () => {
    expect(terraform.backend).toEqual({
      s3: {
        bucket: "titusefferian-tfstate-588497192517",
        key: "live-legacy-lambdas/terraform.tfstate",
        region: "ap-northeast-1",
        encrypt: true,
        use_lockfile: true,
      },
    });
  });
});

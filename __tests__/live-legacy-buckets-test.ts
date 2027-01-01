import { Testing } from "cdktn";
import { targetVersions } from "../cdktf.json";
import { LiveLegacyBucketsStack } from "../stack/aws/live-legacy-buckets-stack";

describe("LiveLegacyBucketsStack", () => {
  const app = Testing.app({ context: { targetVersions } }); // Testing doesn't read cdktf.json.
  const stack = new LiveLegacyBucketsStack(app, "live-legacy-buckets");
  const { provider, terraform, ...others } = JSON.parse(Testing.synth(stack, true));

  // Without its code, the deploy destroys the bucket that is in the state.
  it("has no buckets, policies or CloudFormation stacks left", () => {
    expect(others.resource?.aws_s3_bucket).toBeUndefined();
    expect(others.resource?.aws_s3_bucket_policy).toBeUndefined();
    expect(others.resource?.aws_cloudformation_stack).toBeUndefined();
  });

  // An import block for a resource without code fails the plan.
  // A removed block would take the bucket out of the state and leave it in AWS.
  it("has no resources, imports or other blocks", () => {
    expect(Object.keys(others)).toEqual([]);
  });

  // Terraform needs the provider to destroy what is in the state.
  it("keeps the provider, for this account only", () => {
    expect(provider).toEqual({
      aws: [{ region: "ap-northeast-1", allowed_account_ids: ["588497192517"] }],
    });
  });

  // With another key, Terraform would find an empty state, and the bucket would stay in AWS.
  it("keeps its state where the bucket is recorded", () => {
    expect(terraform.backend).toEqual({
      s3: {
        bucket: "titusefferian-tfstate-588497192517",
        key: "live-legacy-buckets/terraform.tfstate",
        region: "ap-northeast-1",
        encrypt: true,
        use_lockfile: true,
      },
    });
  });
});

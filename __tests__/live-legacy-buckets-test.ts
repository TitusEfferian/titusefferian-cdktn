import { Testing } from "cdktn";
import { targetVersions } from "../cdktf.json";
import { LiveLegacyBucketsStack } from "../stack/aws/live-legacy-buckets-stack";

const TOKYO = "ap-northeast-1";
const OSAKA = "ap-northeast-3";
const SINGAPORE = "ap-southeast-1";
const BEANSTALK = "elasticbeanstalk-ap-northeast-1-588497192517";
const CDK_ASSETS = "cdk-hnb659fds-assets-588497192517-ap-northeast-3";
const CDK_TOOLKIT = "cdk-toolkit-ap-northeast-3";

// Written out once more, so that a change to the stack's list fails here.
const REGIONS: Record<string, string> = {
  [BEANSTALK]: TOKYO,
  "sagemaker-ap-northeast-1-588497192517": TOKYO,
  "sagemaker-studio-588497192517-2tnsdo4bd7t": TOKYO,
  "marriagetokyostack-marriagetokyobucketbcbaaad2-aea0odv10a52": TOKYO,
  "testing-backup20251030135738894300000001": TOKYO,
  "sagemaker-ap-southeast-1-588497192517": SINGAPORE,
  "sagemaker-studio-588497192517-qopmuqinoxs": SINGAPORE,
  "comifuro-map-storage-6abf8b7b25249-production": SINGAPORE,
  "testingusergroupc529d54d7d524ed3835d199ccac1953134409-staging": SINGAPORE,
  "custom-labels-console-ap-southeast-1-1d37d40464": SINGAPORE,
  [CDK_ASSETS]: OSAKA,
};
const POLICIES = [BEANSTALK];

describe("LiveLegacyBucketsStack", () => {
  const app = Testing.app({ context: { targetVersions } }); // Testing doesn't read cdktf.json.
  const stack = new LiveLegacyBucketsStack(app, "live-legacy-buckets");
  const { resource, import: imports, ...blocks } = JSON.parse(Testing.synth(stack, true));

  // toEqual on the whole object, so an extra setting fails too: it would change AWS.
  // The keys are the Terraform addresses. If one changes, Terraform wants to replace the resource.
  it("manages only these resources, and protects them", () => {
    const bucket = (name: string) => ({
      bucket: name,
      region: REGIONS[name],
      force_destroy: true,
      lifecycle: { prevent_destroy: true, ignore_changes: ["tags", "tags_all"] },
    });
    const policy = (name: string) => ({
      bucket: `\${aws_s3_bucket.${name}.id}`,
      region: REGIONS[name],
      policy: JSON.stringify({
        Version: "2012-10-17",
        Statement: [
          {
            Effect: "Deny",
            Principal: { AWS: "*" },
            Action: "s3:DeleteBucket",
            Resource: `arn:aws:s3:::${name}`,
          },
        ],
      }),
      lifecycle: { prevent_destroy: true, ignore_changes: ["policy"] },
    });

    expect(Object.keys(REGIONS)).toHaveLength(11);
    expect(resource).toEqual({
      aws_s3_bucket: Object.fromEntries(Object.keys(REGIONS).map((name) => [name, bucket(name)])),
      aws_s3_bucket_policy: Object.fromEntries(
        POLICIES.map((name) => [`policy-${name}`, policy(name)]),
      ),
      aws_cloudformation_stack: {
        [CDK_TOOLKIT]: {
          name: "CDKToolkit",
          region: OSAKA,
          depends_on: [`aws_s3_bucket.${CDK_ASSETS}`],
          lifecycle: { prevent_destroy: true, ignore_changes: "all" },
        },
      },
    });
  });

  it("imports the existing resources, each from its own region", () => {
    const expected = Object.entries(REGIONS).flatMap(([name, region]) => [
      { to: `aws_s3_bucket.${name}`, id: `${name}@${region}` },
      ...(POLICIES.includes(name)
        ? [{ to: `aws_s3_bucket_policy.policy-${name}`, id: `${name}@${region}` }]
        : []),
      ...(name === CDK_ASSETS
        ? [{ to: `aws_cloudformation_stack.${CDK_TOOLKIT}`, id: `CDKToolkit@${OSAKA}` }]
        : []),
    ]);
    expect(expected).toHaveLength(13);
    expect(imports).toEqual(expected);
  });

  it("has an import for every resource, or Terraform would create it", () => {
    const addresses = Object.entries<object>(resource).flatMap(([type, resources]) =>
      Object.keys(resources).map((id) => `${type}.${id}`),
    );
    expect(imports.map(({ to }: { to: string }) => to).sort()).toEqual(addresses.sort());
  });

  // Without it in the state, the follow-up PR can't delete a bucket that has files.
  it("records force_destroy on every bucket, and doesn't ignore it", () => {
    for (const bucket of Object.values<Record<string, any>>(resource.aws_s3_bucket)) {
      expect(bucket.force_destroy).toBe(true);
      expect(bucket.lifecycle.ignore_changes).not.toContain("force_destroy");
      expect(bucket.lifecycle.ignore_changes).not.toBe("all");
    }
  });

  // The provider's region is Tokyo, where only some of these buckets are.
  it("gives every resource its own region", () => {
    const resources = Object.values<Record<string, Record<string, string>>>(resource).flatMap(
      (byId) => Object.values(byId),
    );
    expect(resources).toHaveLength(13);
    for (const { region } of resources) expect([TOKYO, OSAKA, SINGAPORE]).toContain(region);
    for (const [name, region] of Object.entries(REGIONS)) {
      expect(resource.aws_s3_bucket[name].region).toBe(region);
    }
    expect(resource.aws_s3_bucket_policy[`policy-${BEANSTALK}`].region).toBe(TOKYO);
  });

  // Elastic Beanstalk's policy denies s3:DeleteBucket. The reference makes Terraform destroy it first.
  it("ties each policy to its bucket, and leaves the real policy as it is", () => {
    for (const name of POLICIES) {
      const policy = resource.aws_s3_bucket_policy[`policy-${name}`];
      expect(policy.bucket).toBe(`\${aws_s3_bucket.${name}.id}`);
      expect(policy.lifecycle.ignore_changes).toEqual(["policy"]);
    }
  });

  // What depends on something is destroyed before it. The stack keeps the bucket, but deletes its
  // own policy on it, so the stack must go while the bucket is still there.
  it("destroys the CDK toolkit before its bucket, and leaves the real stack as it is", () => {
    const toolkit = resource.aws_cloudformation_stack[CDK_TOOLKIT];
    expect(toolkit.name).toBe("CDKToolkit");
    expect(toolkit.region).toBe(OSAKA);
    expect(toolkit.depends_on).toEqual([`aws_s3_bucket.${CDK_ASSETS}`]);
    expect(toolkit.lifecycle).toEqual({ prevent_destroy: true, ignore_changes: "all" });
    expect(resource.aws_s3_bucket[CDK_ASSETS].depends_on).toBeUndefined();
  });

  // cdktn garbles the longer one in its log, and ci/report.ts then leaves the line out.
  it("has no ID that is another one plus a dash", () => {
    const ids = Object.values<object>(resource).flatMap((byId) => Object.keys(byId));
    expect(ids).toHaveLength(13);
    for (const id of ids) {
      expect(ids.filter((other) => other.startsWith(`${id}-`))).toEqual([]);
    }
  });

  it("uses only this account, and has no other blocks", () => {
    const { provider, terraform, ...others } = blocks;
    expect(provider).toEqual({
      aws: [{ region: "ap-northeast-1", allowed_account_ids: ["588497192517"] }],
    });
    expect(Object.keys(others)).toEqual([]);
  });
});

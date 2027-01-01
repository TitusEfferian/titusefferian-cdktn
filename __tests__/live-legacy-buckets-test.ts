import { Testing } from "cdktn";
import { targetVersions } from "../cdktf.json";
import { LiveLegacyBucketsStack } from "../stack/aws/live-legacy-buckets-stack";

const JAKARTA = "ap-southeast-3";
const SINGAPORE = "ap-southeast-1";
const BEANSTALK_JAKARTA = "elasticbeanstalk-ap-southeast-3-588497192517";
const BEANSTALK_SINGAPORE = "elasticbeanstalk-ap-southeast-1-588497192517";

// Written out once more, so that a change to the stack's list fails here.
const REGIONS: Record<string, string> = {
  [BEANSTALK_JAKARTA]: JAKARTA,
  [BEANSTALK_SINGAPORE]: SINGAPORE,
  "event-jejepangan-storage-3092c88362344-production": SINGAPORE,
  "amplify-testingamplify4-staging-104307-deployment": SINGAPORE,
  "amplify-testingverified-staging-75706-deployment": SINGAPORE,
  "amplify-testingfunc-staging-21521-deployment": SINGAPORE,
  "amplify-testingnewamplify-staging-50236-deployment": SINGAPORE,
  "amplify-testingclone-staging-150405-deployment": SINGAPORE,
  "amplify-testingclone-dev-154847-deployment": SINGAPORE,
  "amplify-testingkinesis-staging-161412-deployment": SINGAPORE,
  "amplify-testinganalytics-staging-45427-deployment": SINGAPORE,
  "amplify-testingflutterpinpoi-staging-121333-deployment": SINGAPORE,
  "amplify-testingclone-staging-151348-deployment": SINGAPORE,
  "amplify-testingclone-dev-152216-deployment": SINGAPORE,
  "amplify-testingamplify-staging-135658-deployment": SINGAPORE,
  "amplify-testingdatastoreanal-staging-45415-deployment": SINGAPORE,
  "amplify-trypinpoint-staging-32143-deployment": SINGAPORE,
};
const POLICIES = [BEANSTALK_JAKARTA, BEANSTALK_SINGAPORE];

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

    expect(Object.keys(REGIONS)).toHaveLength(17);
    expect(resource).toEqual({
      aws_s3_bucket: Object.fromEntries(Object.keys(REGIONS).map((name) => [name, bucket(name)])),
      aws_s3_bucket_policy: Object.fromEntries(
        POLICIES.map((name) => [`policy-${name}`, policy(name)]),
      ),
    });
  });

  it("imports the existing resources, each from its own region", () => {
    const expected = Object.entries(REGIONS).flatMap(([name, region]) => [
      { to: `aws_s3_bucket.${name}`, id: `${name}@${region}` },
      ...(POLICIES.includes(name)
        ? [{ to: `aws_s3_bucket_policy.policy-${name}`, id: `${name}@${region}` }]
        : []),
    ]);
    expect(expected).toHaveLength(19);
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
    }
  });

  // The provider's region is Tokyo, where none of these buckets are.
  it("gives every resource its own region", () => {
    const resources = Object.values<Record<string, Record<string, string>>>(resource).flatMap(
      (byId) => Object.values(byId),
    );
    expect(resources).toHaveLength(19);
    for (const { region } of resources) expect([JAKARTA, SINGAPORE]).toContain(region);
    expect(resource.aws_s3_bucket[BEANSTALK_JAKARTA].region).toBe(JAKARTA);
    expect(resource.aws_s3_bucket_policy[`policy-${BEANSTALK_JAKARTA}`].region).toBe(JAKARTA);
  });

  // Elastic Beanstalk's policy denies s3:DeleteBucket. The reference makes Terraform destroy it first.
  it("ties each policy to its bucket, and leaves the real policy as it is", () => {
    for (const name of POLICIES) {
      const policy = resource.aws_s3_bucket_policy[`policy-${name}`];
      expect(policy.bucket).toBe(`\${aws_s3_bucket.${name}.id}`);
      expect(policy.lifecycle.ignore_changes).toEqual(["policy"]);
    }
  });

  // cdktn garbles the longer one in its log, and ci/report.ts then leaves the line out.
  it("has no ID that is another one plus a dash", () => {
    const ids = Object.values<object>(resource).flatMap((byId) => Object.keys(byId));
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

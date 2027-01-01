import { Testing } from "cdktn";
import { targetVersions } from "../cdktf.json";
import { LiveLegacyBucketsStack } from "../stack/aws/live-legacy-buckets-stack";

const TOKYO = "ap-northeast-1";
const JAKARTA = "ap-southeast-3";

// Written out once more, so that a change to the stack's list fails here.
const REGIONS: Record<string, string> = {
  "titus-temp-jakarta": JAKARTA,
};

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

    expect(Object.keys(REGIONS)).toHaveLength(1);
    expect(resource).toEqual({
      aws_s3_bucket: Object.fromEntries(Object.keys(REGIONS).map((name) => [name, bucket(name)])),
    });
  });

  // The bucket has no policy, and no CloudFormation stack owns it, so there is nothing else to import.
  it("has no bucket policies or CloudFormation stacks", () => {
    expect(resource.aws_s3_bucket_policy).toBeUndefined();
    expect(resource.aws_cloudformation_stack).toBeUndefined();
  });

  it("imports the existing resources, each from its own region", () => {
    const expected = Object.entries(REGIONS).map(([name, region]) => ({
      to: `aws_s3_bucket.${name}`,
      id: `${name}@${region}`,
    }));
    expect(expected).toHaveLength(1);
    expect(imports).toEqual(expected);
    expect(imports).toEqual([
      { to: "aws_s3_bucket.titus-temp-jakarta", id: "titus-temp-jakarta@ap-southeast-3" },
    ]);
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

  // The provider's region is Tokyo, where this bucket isn't.
  it("gives every resource its own region", () => {
    const resources = Object.values<Record<string, Record<string, string>>>(resource).flatMap(
      (byId) => Object.values(byId),
    );
    expect(resources).toHaveLength(1);
    for (const { region } of resources) expect(region).toBe(JAKARTA);
    for (const [name, region] of Object.entries(REGIONS)) {
      expect(resource.aws_s3_bucket[name].region).toBe(region);
    }
  });

  // cdktn garbles the longer one in its log, and ci/report.ts then leaves the line out.
  it("has no ID that is another one plus a dash", () => {
    const ids = Object.values<object>(resource).flatMap((byId) => Object.keys(byId));
    expect(ids).toHaveLength(1);
    for (const id of ids) {
      expect(ids.filter((other) => other.startsWith(`${id}-`))).toEqual([]);
    }
  });

  it("uses only this account, and has no other blocks", () => {
    const { provider, terraform, ...others } = blocks;
    expect(provider).toEqual({
      aws: [{ region: TOKYO, allowed_account_ids: ["588497192517"] }],
    });
    expect(Object.keys(others)).toEqual([]);
  });

  // The stack's ID is the key of the state. With another key, the follow-up PR would find an empty
  // state, and the bucket would stay in AWS.
  it("keeps its state under the same key as before", () => {
    expect(blocks.terraform.backend).toEqual({
      s3: {
        bucket: "titusefferian-tfstate-588497192517",
        key: "live-legacy-buckets/terraform.tfstate",
        region: TOKYO,
        encrypt: true,
        use_lockfile: true,
      },
    });
  });
});

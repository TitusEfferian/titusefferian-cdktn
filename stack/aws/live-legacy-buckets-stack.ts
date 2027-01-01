/* eslint-disable sonarjs/constructor-for-side-effects -- constructs register themselves in their scope */
import { Construct } from "constructs";
import { S3Bucket } from "../../.gen/providers/aws/s3-bucket";
import { AwsStack } from "./aws-stack";

interface LegacyBucket {
  bucket: string;
  region: string;
}

const JAKARTA = "ap-southeast-3";

// Left over, and no longer used. It has no bucket policy, and no CloudFormation stack owns it.
// The bucket's name is its ID, so taking one out of this list doesn't touch the others.
const BUCKETS: LegacyBucket[] = [{ bucket: "titus-temp-jakarta", region: JAKARTA }];

/**
 * Imports the buckets, so that deleting this code destroys them.
 * The provider's region isn't that of every bucket, so each resource sets its own.
 */
export class LiveLegacyBucketsStack extends AwsStack {
  constructor(scope: Construct, id: string) {
    super(scope, id);

    for (const { bucket, region } of BUCKETS) {
      // forceDestroy isn't ignored: it must get into the state, or a bucket with files can't be deleted.
      new S3Bucket(this, bucket, {
        bucket,
        region,
        forceDestroy: true,
        lifecycle: { preventDestroy: true, ignoreChanges: ["tags", "tags_all"] },
      }).importFrom(`${bucket}@${region}`);
    }
  }
}

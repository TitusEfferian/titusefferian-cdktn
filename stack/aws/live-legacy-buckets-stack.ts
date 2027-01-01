/* eslint-disable sonarjs/constructor-for-side-effects -- constructs register themselves in their scope */
import { Construct } from "constructs";
import { S3Bucket } from "../../.gen/providers/aws/s3-bucket";
import { S3BucketPolicy } from "../../.gen/providers/aws/s3-bucket-policy";
import { ACCOUNT, AwsStack } from "./aws-stack";

interface LegacyBucket {
  bucket: string;
  region: string;
  /** Elastic Beanstalk's policy denies s3:DeleteBucket, so it must go before the bucket. */
  hasPolicy?: boolean;
}

const JAKARTA = "ap-southeast-3";
const SINGAPORE = "ap-southeast-1";

// Left over from Amplify and Elastic Beanstalk apps that no longer exist.
// The bucket's name is its ID, so taking one out of this list doesn't touch the others.
const BUCKETS: LegacyBucket[] = [
  { bucket: `elasticbeanstalk-${JAKARTA}-${ACCOUNT}`, region: JAKARTA, hasPolicy: true },
  { bucket: `elasticbeanstalk-${SINGAPORE}-${ACCOUNT}`, region: SINGAPORE, hasPolicy: true },
  ...[
    "event-jejepangan-storage-3092c88362344-production",
    "amplify-testingamplify4-staging-104307-deployment",
    "amplify-testingverified-staging-75706-deployment",
    "amplify-testingfunc-staging-21521-deployment",
    "amplify-testingnewamplify-staging-50236-deployment",
    "amplify-testingclone-staging-150405-deployment",
    "amplify-testingclone-dev-154847-deployment",
    "amplify-testingkinesis-staging-161412-deployment",
    "amplify-testinganalytics-staging-45427-deployment",
    "amplify-testingflutterpinpoi-staging-121333-deployment",
    "amplify-testingclone-staging-151348-deployment",
    "amplify-testingclone-dev-152216-deployment",
    "amplify-testingamplify-staging-135658-deployment",
    "amplify-testingdatastoreanal-staging-45415-deployment",
    "amplify-trypinpoint-staging-32143-deployment",
  ].map((bucket) => ({ bucket, region: SINGAPORE })),
];

// Only there because the argument is required: the real policy stays, as changes to it are ignored.
const placeholderPolicy = (bucket: string) =>
  JSON.stringify({
    Version: "2012-10-17",
    Statement: [
      {
        Effect: "Deny",
        Principal: { AWS: "*" },
        Action: "s3:DeleteBucket",
        Resource: `arn:aws:s3:::${bucket}`,
      },
    ],
  });

/**
 * Imports the buckets, so that deleting this code destroys them.
 * The provider's region is another one, so each resource sets its own.
 */
export class LiveLegacyBucketsStack extends AwsStack {
  constructor(scope: Construct, id: string) {
    super(scope, id);

    for (const { bucket, region, hasPolicy } of BUCKETS) {
      // forceDestroy isn't ignored: it must get into the state, or a bucket with files can't be deleted.
      const s3Bucket = new S3Bucket(this, bucket, {
        bucket,
        region,
        forceDestroy: true,
        lifecycle: { preventDestroy: true, ignoreChanges: ["tags", "tags_all"] },
      });
      s3Bucket.importFrom(`${bucket}@${region}`);

      if (hasPolicy) {
        // The reference to the bucket makes Terraform destroy the policy first.
        // The ID starts with "policy-": an ID may not be another one plus a dash.
        new S3BucketPolicy(this, `policy-${bucket}`, {
          bucket: s3Bucket.id,
          region,
          policy: placeholderPolicy(bucket),
          lifecycle: { preventDestroy: true, ignoreChanges: ["policy"] },
        }).importFrom(`${bucket}@${region}`);
      }
    }
  }
}

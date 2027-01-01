/* eslint-disable sonarjs/constructor-for-side-effects -- constructs register themselves in their scope */
import { Construct } from "constructs";
import { CloudformationStack } from "../../.gen/providers/aws/cloudformation-stack";
import { S3Bucket } from "../../.gen/providers/aws/s3-bucket";
import { S3BucketPolicy } from "../../.gen/providers/aws/s3-bucket-policy";
import { ACCOUNT, AwsStack } from "./aws-stack";

interface LegacyBucket {
  bucket: string;
  region: string;
  /** Elastic Beanstalk's policy denies s3:DeleteBucket, so it must go before the bucket. */
  hasPolicy?: boolean;
  /** The CloudFormation stack that made the bucket, and keeps it when the stack is deleted. */
  stack?: { id: string; name: string };
}

const TOKYO = "ap-northeast-1";
const OSAKA = "ap-northeast-3";
const SINGAPORE = "ap-southeast-1";

// Left over from SageMaker, Elastic Beanstalk, Amplify, Rekognition and CDK, which no longer use them.
// The bucket's name is its ID, so taking one out of this list doesn't touch the others.
const BUCKETS: LegacyBucket[] = [
  { bucket: `elasticbeanstalk-${TOKYO}-${ACCOUNT}`, region: TOKYO, hasPolicy: true },
  ...[
    `sagemaker-${TOKYO}-${ACCOUNT}`,
    `sagemaker-studio-${ACCOUNT}-2tnsdo4bd7t`,
    "marriagetokyostack-marriagetokyobucketbcbaaad2-aea0odv10a52",
    "testing-backup20251030135738894300000001",
  ].map((bucket) => ({ bucket, region: TOKYO })),
  ...[
    `sagemaker-${SINGAPORE}-${ACCOUNT}`,
    `sagemaker-studio-${ACCOUNT}-qopmuqinoxs`,
    "comifuro-map-storage-6abf8b7b25249-production",
    "testingusergroupc529d54d7d524ed3835d199ccac1953134409-staging",
    `custom-labels-console-${SINGAPORE}-1d37d40464`,
  ].map((bucket) => ({ bucket, region: SINGAPORE })),
  // What CDK needs to deploy to a region. Nothing else is left in this one.
  {
    bucket: `cdk-hnb659fds-assets-${ACCOUNT}-${OSAKA}`,
    region: OSAKA,
    stack: { id: `cdk-toolkit-${OSAKA}`, name: "CDKToolkit" },
  },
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
 * The provider's region isn't that of every bucket, so each resource sets its own.
 */
export class LiveLegacyBucketsStack extends AwsStack {
  constructor(scope: Construct, id: string) {
    super(scope, id);

    for (const { bucket, region, hasPolicy, stack } of BUCKETS) {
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

      if (stack) {
        // What depends on something is destroyed before it. So the stack goes first and deletes its
        // policy on the bucket, which it keeps. Its template isn't here: all changes are ignored.
        new CloudformationStack(this, stack.id, {
          name: stack.name,
          region,
          dependsOn: [s3Bucket],
          lifecycle: { preventDestroy: true, ignoreChanges: "all" },
        }).importFrom(`${stack.name}@${region}`);
      }
    }
  }
}

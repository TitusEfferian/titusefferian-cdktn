import { AwsStack } from "./aws-stack";

/**
 * Held 17 S3 buckets that Amplify and Elastic Beanstalk apps left behind, and the policies of two of them.
 * Their code is gone, so the next deploy destroys them.
 *
 * The empty stack stays, with the same ID, provider and state: CI only deploys stacks that exist, and the ID
 * is the key of the state. Without the stack, or with another ID, the buckets would stay in AWS, and no code
 * would manage them. Delete the stack in a later cleanup, when that deploy has finished.
 */
export class LiveLegacyBucketsStack extends AwsStack {}

import { AwsStack } from "./aws-stack";

/**
 * Held the S3 bucket titus-temp-jakarta in ap-southeast-3, which was left over and no longer used.
 * Its code is gone, so the next deploy destroys it, with everything in it.
 *
 * The empty stack stays, with the same ID, provider and state: CI only deploys stacks that exist, and the ID
 * is the key of the state. Without the stack, or with another ID, the bucket would stay in AWS, and no code
 * would manage it. Delete the stack in a later cleanup, when that deploy has finished.
 */
export class LiveLegacyBucketsStack extends AwsStack {}

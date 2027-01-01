import { AwsStack } from "./aws-stack";

/**
 * Held 11 S3 buckets that SageMaker, Elastic Beanstalk, Amplify, Rekognition and CDK left behind, the policy
 * of one of them, and the CloudFormation stack CDKToolkit in ap-northeast-3.
 * Their code is gone, so the next deploy destroys them.
 *
 * The empty stack stays, with the same ID, provider and state: CI only deploys stacks that exist, and the ID
 * is the key of the state. Without the stack, or with another ID, the resources would stay in AWS, and no code
 * would manage them. Delete the stack in a later cleanup, when that deploy has finished.
 */
export class LiveLegacyBucketsStack extends AwsStack {}

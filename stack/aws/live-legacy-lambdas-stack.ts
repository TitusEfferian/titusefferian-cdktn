import { AwsStack } from "./aws-stack";

/**
 * Held 124 Lambda functions in ap-southeast-1 that the Amplify console made in 2022 for its login, with
 * their 30 roles and each role's inline policy. Nothing used them anymore.
 * Their code is gone, so the next deploy destroys them. Step 2 of 3.
 *
 * The empty stack stays, with the same ID, provider and state: CI only deploys stacks that exist, and the ID
 * is the key of the state. Without the stack, or with another ID, they would stay in AWS, and no code
 * would manage them. Delete the stack in a later cleanup, when that deploy has finished.
 */
export class LiveLegacyLambdasStack extends AwsStack {}

import { S3Backend, type TerraformStack } from "cdktn";

export const ACCOUNT = "588497192517";
export const REGION = "ap-northeast-1";
export const STATE_BUCKET = `titusefferian-tfstate-${ACCOUNT}`;

/** Keeps the state of a stack in the bucket, under the stack's name. */
export function addStateBackend(stack: TerraformStack): void {
  // The backbone stack creates the very bucket that will hold its state, so its first
  // deploy runs with BOOTSTRAP=1 and keeps the state on this machine.
  if (process.env.BOOTSTRAP) return;
  new S3Backend(stack, {
    bucket: STATE_BUCKET,
    key: `${stack.node.id}/terraform.tfstate`,
    region: REGION,
    encrypt: true,
    useLockfile: true,
  });
}

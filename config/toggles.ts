// On the next merge, true creates the EKS cluster and its network, and false destroys them.
export const EKS_ENABLED = false;

// true sends the cluster's control plane logs to CloudWatch. To clean up, use two PRs:
// 1. Set EKS_ENABLED to false. The log group stays.
// 2. When that deploy is done, set this to false. The log group and its logs are deleted.
// Not both at once: EKS can send logs for minutes after the cluster is gone, and would create a
// deleted log group again.
export const EKS_LOGS_ENABLED = false;

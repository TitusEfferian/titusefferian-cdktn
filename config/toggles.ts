// On the next merge, true creates the EKS cluster and its network, and false destroys them.
export const EKS_ENABLED = false;

// Control plane logs while the cluster is on. They cost almost as much as the cluster, and are deleted with it.
export const EKS_LOGS_ENABLED = true;

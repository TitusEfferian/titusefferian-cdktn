/* eslint-disable sonarjs/constructor-for-side-effects -- constructs register themselves in their scope */
import { Construct } from "constructs";
import { EksAccessPolicyAssociation } from "../../.gen/providers/aws/eks-access-policy-association";
import { SecretV1 } from "../../.gen/providers/kubernetes/secret-v1";
import { TimeProvider } from "../../.gen/providers/time/provider";
import { EksCapability } from "../../.gen/modules/eks-capability";
import { ACCOUNT, AwsStack, REGION } from "../aws/aws-stack";
import { CLUSTER_NAME } from "../aws/eks-stack";
import { SSO_INSTANCE_ARN, SSO_USER_ID } from "../aws/live-sso-stack";
import { connectToCluster, type WorkloadOptions } from "./workload";

export const ARGOCD_NAMESPACE = "argocd";
export const ARGOCD_DESTINATION = "in-cluster";
export const ARGOCD_PROJECT = "default";

export class ArgocdStack extends AwsStack {
  constructor(scope: Construct, id: string, options: WorkloadOptions) {
    super(scope, id);
    connectToCluster(this, "ARGOCD_ENABLED", options);
    new TimeProvider(this, "time");
    if (!options.enabled) return;

    // The role's name must stay a prefix, the module's default. EKS keeps the access entry of a
    // deleted capability, and that entry doesn't work for a new role with the same name.
    const capability = new EksCapability(this, "capability", {
      name: "argocd",
      type: "ARGOCD",
      clusterName: CLUSTER_NAME,
      configuration: {
        argo_cd: {
          namespace: ARGOCD_NAMESPACE,
          aws_idc: { idc_instance_arn: SSO_INSTANCE_ARN },
          rbac_role_mapping: [{ role: "ADMIN", identity: [{ id: SSO_USER_ID, type: "SSO_USER" }] }],
        },
      },
    });

    new EksAccessPolicyAssociation(this, "cluster-admin", {
      clusterName: CLUSTER_NAME,
      principalArn: capability.iamRoleArnOutput,
      policyArn: "arn:aws:eks::aws:cluster-access-policy/AmazonEKSClusterAdminPolicy",
      accessScope: { type: "cluster" },
      dependsOn: [capability], // EKS creates the role's access entry with the capability.
    });

    // Argo CD can't deploy to its own cluster until it's registered, and only accepts its ARN.
    new SecretV1(this, "in-cluster", {
      metadata: {
        name: ARGOCD_DESTINATION,
        namespace: ARGOCD_NAMESPACE,
        labels: { "argocd.argoproj.io/secret-type": "cluster" },
      },
      data: {
        name: ARGOCD_DESTINATION,
        server: `arn:aws:eks:${REGION}:${ACCOUNT}:cluster/${CLUSTER_NAME}`,
        project: ARGOCD_PROJECT,
      },
      dependsOn: [capability],
    });
  }
}

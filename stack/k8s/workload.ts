/* eslint-disable sonarjs/constructor-for-side-effects -- constructs register themselves in their scope */
import { Fn, type TerraformStack } from "cdktn";
import { AcmCertificate } from "../../.gen/providers/aws/acm-certificate";
import { AcmCertificateValidation } from "../../.gen/providers/aws/acm-certificate-validation";
import { DataAwsEksCluster } from "../../.gen/providers/aws/data-aws-eks-cluster";
import { DataAwsLbHostedZoneId } from "../../.gen/providers/aws/data-aws-lb-hosted-zone-id";
import { Route53Record } from "../../.gen/providers/aws/route53-record";
import {
  DataKubernetesIngressV1,
  type DataKubernetesIngressV1Config,
} from "../../.gen/providers/kubernetes/data-kubernetes-ingress-v1";
import { KubernetesProvider } from "../../.gen/providers/kubernetes/provider";
import type * as toggles from "../../config/toggles";
import { DNS_ZONE_ID, REGION } from "../aws/aws-stack";
import { CLUSTER_NAME, type EksStack } from "../aws/eks-stack";

export interface WorkloadOptions {
  eks: EksStack;
  clusterEnabled: boolean;
  enabled: boolean;
}

export function connectToCluster(
  stack: TerraformStack,
  toggle: keyof typeof toggles,
  { eks, clusterEnabled, enabled }: WorkloadOptions,
): void {
  if (enabled && !clusterEnabled) {
    throw new Error(`${toggle} needs EKS_ENABLED: ${stack.node.id} can't run without the cluster.`);
  }

  if (!clusterEnabled) {
    eks.addDependency(stack);
    return;
  }
  stack.addDependency(eks);

  const cluster = new DataAwsEksCluster(stack, "cluster", { name: CLUSTER_NAME });
  new KubernetesProvider(stack, "kubernetes", {
    host: cluster.endpoint,
    clusterCaCertificate: Fn.base64decode(cluster.certificateAuthority.get(0).data),
    exec: [
      {
        apiVersion: "client.authentication.k8s.io/v1beta1",
        command: "aws",
        args: ["eks", "get-token", "--cluster-name", CLUSTER_NAME, "--region", REGION],
      },
    ],
  });
}

export function validatedCertificate(stack: TerraformStack, host: string): string {
  const certificate = new AcmCertificate(stack, "certificate", {
    domainName: host,
    validationMethod: "DNS",
    lifecycle: { createBeforeDestroy: true },
  });
  const validation = certificate.domainValidationOptions.get(0);
  const validationRecord = new Route53Record(stack, "certificate-validation-record", {
    zoneId: DNS_ZONE_ID,
    name: validation.resourceRecordName,
    type: validation.resourceRecordType,
    ttl: 60,
    records: [validation.resourceRecordValue],
  });
  const validated = new AcmCertificateValidation(stack, "certificate-validation", {
    certificateArn: certificate.arn,
    validationRecordFqdns: [validationRecord.fqdn],
  });
  return validated.certificateArn;
}

export function aliasRecord(
  stack: TerraformStack,
  host: string,
  ingress: DataKubernetesIngressV1Config,
): void {
  const liveIngress = new DataKubernetesIngressV1(stack, "live-ingress", ingress);
  const albZone = new DataAwsLbHostedZoneId(stack, "alb-zone", { loadBalancerType: "application" });
  new Route53Record(stack, "record", {
    zoneId: DNS_ZONE_ID,
    name: host,
    type: "A",
    alias: {
      name: liveIngress.status.get(0).loadBalancer.get(0).ingress.get(0).hostname,
      zoneId: albZone.id,
      evaluateTargetHealth: false,
    },
  });
}

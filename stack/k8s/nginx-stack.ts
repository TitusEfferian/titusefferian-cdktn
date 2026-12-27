import { App as K8sApp } from "cdk8s";
import { Fn } from "cdktn";
import { Construct } from "constructs";
import { AcmCertificate } from "@cdktn/provider-aws/lib/acm-certificate";
import { AcmCertificateValidation } from "@cdktn/provider-aws/lib/acm-certificate-validation";
import { DataAwsEksCluster } from "@cdktn/provider-aws/lib/data-aws-eks-cluster";
import { DataAwsLbHostedZoneId } from "@cdktn/provider-aws/lib/data-aws-lb-hosted-zone-id";
import { Route53Record } from "@cdktn/provider-aws/lib/route53-record";
import { DataKubernetesIngressV1 } from "@cdktn/provider-kubernetes/lib/data-kubernetes-ingress-v1";
import { Manifest } from "@cdktn/provider-kubernetes/lib/manifest";
import { KubernetesProvider } from "@cdktn/provider-kubernetes/lib/provider";
import { AwsStack, DNS_ZONE_ID, REGION } from "../aws/aws-stack";
import { CLUSTER_NAME, type EksStack } from "../aws/eks-stack";
import { NginxChart } from "./nginx-chart";

const HOST = "nginx.titusefferian.dev";

interface NginxOptions {
  eks: EksStack;
  clusterEnabled: boolean;
  enabled: boolean;
}

export class NginxStack extends AwsStack {
  constructor(scope: Construct, id: string, { eks, clusterEnabled, enabled }: NginxOptions) {
    super(scope, id);
    if (enabled && !clusterEnabled) {
      throw new Error("NGINX_ENABLED needs EKS_ENABLED: nginx can't run without the cluster.");
    }

    if (!clusterEnabled) {
      eks.addDependency(this);
      return;
    }
    this.addDependency(eks);

    const cluster = new DataAwsEksCluster(this, "cluster", { name: CLUSTER_NAME });
    new KubernetesProvider(this, "kubernetes", {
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
    if (!enabled) return;

    const certificate = new AcmCertificate(this, "certificate", {
      domainName: HOST,
      validationMethod: "DNS",
      lifecycle: { createBeforeDestroy: true },
    });
    const validation = certificate.domainValidationOptions.get(0);
    const validationRecord = new Route53Record(this, "certificate-validation-record", {
      zoneId: DNS_ZONE_ID,
      name: validation.resourceRecordName,
      type: validation.resourceRecordType,
      ttl: 60,
      records: [validation.resourceRecordValue],
    });
    const validated = new AcmCertificateValidation(this, "certificate-validation", {
      certificateArn: certificate.arn,
      validationRecordFqdns: [validationRecord.fqdn],
    });

    const chart = new NginxChart(new K8sApp(), "nginx", {
      host: HOST,
      certificateArn: validated.certificateArn,
    });

    const namespace = new Manifest(this, "namespace", {
      manifest: chart.namespaceObject.toJson(),
    });
    const deployment = new Manifest(this, "deployment", {
      manifest: chart.deployment.toJson(),
      dependsOn: [namespace],
    });
    const service = new Manifest(this, "service", {
      manifest: chart.service.toJson(),
      dependsOn: [namespace, deployment],
    });
    const ingressClass = new Manifest(this, "ingress-class", {
      manifest: chart.ingressClass.toJson(),
    });
    const ingress = new Manifest(this, "ingress", {
      manifest: chart.ingress.toJson(),
      dependsOn: [namespace, service, ingressClass],
      wait: { fields: { "status.loadBalancer.ingress[0].hostname": ".+" } },
      timeouts: { create: "20m", update: "20m", delete: "20m" },
    });

    const liveIngress = new DataKubernetesIngressV1(this, "live-ingress", {
      metadata: { name: chart.ingress.name, namespace: chart.namespaceObject.name },
      dependsOn: [ingress],
    });
    const albZone = new DataAwsLbHostedZoneId(this, "alb-zone", {
      loadBalancerType: "application",
    });
    new Route53Record(this, "record", {
      zoneId: DNS_ZONE_ID,
      name: HOST,
      type: "A",
      alias: {
        name: liveIngress.status.get(0).loadBalancer.get(0).ingress.get(0).hostname,
        zoneId: albZone.id,
        evaluateTargetHealth: false,
      },
    });
  }
}

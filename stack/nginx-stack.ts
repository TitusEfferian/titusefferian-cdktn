import { Fn } from "cdktn";
import { Construct } from "constructs";
import { AcmCertificate } from "@cdktn/provider-aws/lib/acm-certificate";
import { AcmCertificateValidation } from "@cdktn/provider-aws/lib/acm-certificate-validation";
import { DataAwsEksCluster } from "@cdktn/provider-aws/lib/data-aws-eks-cluster";
import { DataAwsLbHostedZoneId } from "@cdktn/provider-aws/lib/data-aws-lb-hosted-zone-id";
import { Route53Record } from "@cdktn/provider-aws/lib/route53-record";
import { DeploymentV1 } from "@cdktn/provider-kubernetes/lib/deployment-v1";
import { IngressClassV1 } from "@cdktn/provider-kubernetes/lib/ingress-class-v1";
import { IngressV1 } from "@cdktn/provider-kubernetes/lib/ingress-v1";
import { NamespaceV1 } from "@cdktn/provider-kubernetes/lib/namespace-v1";
import { KubernetesProvider } from "@cdktn/provider-kubernetes/lib/provider";
import { ServiceV1 } from "@cdktn/provider-kubernetes/lib/service-v1";
import { AwsStack, DNS_ZONE_ID, REGION } from "./aws-stack";
import { CLUSTER_NAME, type EksStack } from "./eks-stack";

const NAME = "nginx";
const HOST = "nginx.titusefferian.dev";
const PORT = 8080;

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

    // cdktn deploys in this order even when it destroys. A cluster that's going away has to wait
    // for this stack: if nginx is still there, this stack fails, and the cluster stays.
    if (!clusterEnabled) {
      eks.addDependency(this);
      return;
    }
    this.addDependency(eks);

    // Also there when nginx is off: Terraform needs them to delete it.
    const cluster = new DataAwsEksCluster(this, "cluster", { name: CLUSTER_NAME });
    new KubernetesProvider(this, "kubernetes", {
      host: cluster.endpoint,
      clusterCaCertificate: Fn.base64decode(cluster.certificateAuthority.get(0).data),
      // Not a fixed token: it expires after 15 minutes, and a deploy can take longer.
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

    // The references below also set the order: the Ingress is deleted first, and Terraform waits
    // until its load balancer is gone.
    const namespace = new NamespaceV1(this, "namespace", { metadata: [{ name: NAME }] });
    const deployment = new DeploymentV1(this, "deployment", {
      metadata: { name: NAME, namespace: namespace.metadata.get(0).name },
      spec: {
        replicas: "1",
        selector: { matchLabels: { app: NAME } },
        template: {
          metadata: { labels: { app: NAME } },
          spec: {
            container: [
              {
                name: NAME,
                image: "nginx/nginx-unprivileged:1.30.9-alpine-slim",
                port: [{ containerPort: PORT }],
                readinessProbe: { httpGet: { path: "/", port: `${PORT}` } },
                resources: { requests: { cpu: "10m", memory: "32Mi" } },
              },
            ],
          },
        },
      },
    });
    const service = new ServiceV1(this, "service", {
      metadata: { name: NAME, namespace: namespace.metadata.get(0).name },
      spec: {
        type: "ClusterIP",
        selector: deployment.spec.selector.matchLabels,
        port: [{ port: 80, targetPort: `${PORT}` }],
      },
    });

    // The load balancer controller is part of EKS Auto Mode, so there is nothing to install.
    const ingressClass = new IngressClassV1(this, "ingress-class", {
      metadata: { name: "alb" },
      spec: { controller: "eks.amazonaws.com/alb" },
    });
    const ingress = new IngressV1(this, "ingress", {
      waitForLoadBalancer: true,
      metadata: {
        name: NAME,
        namespace: namespace.metadata.get(0).name,
        annotations: {
          "alb.ingress.kubernetes.io/scheme": "internet-facing",
          "alb.ingress.kubernetes.io/target-type": "ip",
          "alb.ingress.kubernetes.io/listen-ports": '[{"HTTP": 80}, {"HTTPS": 443}]',
          "alb.ingress.kubernetes.io/ssl-redirect": "443",
          // From the validation, so the Ingress waits until the certificate is issued.
          "alb.ingress.kubernetes.io/certificate-arn": validated.certificateArn,
        },
      },
      spec: {
        ingressClassName: ingressClass.metadata.name,
        rule: [
          {
            host: HOST,
            http: {
              path: [
                {
                  path: "/",
                  pathType: "Prefix",
                  backend: {
                    service: {
                      name: service.metadata.name,
                      port: { number: service.spec.port.get(0).port },
                    },
                  },
                },
              ],
            },
          },
        ],
      },
    });

    const albZone = new DataAwsLbHostedZoneId(this, "alb-zone", {
      loadBalancerType: "application",
    });
    new Route53Record(this, "record", {
      zoneId: DNS_ZONE_ID,
      name: HOST,
      type: "A",
      alias: {
        name: ingress.status.get(0).loadBalancer.get(0).ingress.get(0).hostname,
        zoneId: albZone.id,
        evaluateTargetHealth: false,
      },
    });
  }
}

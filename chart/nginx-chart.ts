import { Chart } from "cdk8s";
import { k8s } from "cdk8s-plus-37"; // 37 is for Kubernetes 1.37 and up: never newer than the cluster.
import { Construct } from "constructs";

const NAME = "nginx";
const LABELS = { app: NAME };
const PORT = 8080;
const SERVICE_PORT = 80;

interface NginxChartProps {
  host: string;
  certificateArn: string;
}

/** The Kubernetes objects of nginx, which serves its default welcome page. */
export class NginxChart extends Chart {
  // Not "namespace": Chart has a property with that name, which must stay empty (see below).
  readonly namespaceObject: k8s.KubeNamespace;
  readonly deployment: k8s.KubeDeployment;
  readonly service: k8s.KubeService;
  readonly ingressClass: k8s.KubeIngressClass;
  readonly ingress: k8s.KubeIngress;

  constructor(scope: Construct, id: string, { host, certificateArn }: NginxChartProps) {
    // No namespace here: cdk8s would also put it on the Namespace and the IngressClass, and the
    // Terraform provider rejects that. Every object gets a name, or cdk8s makes one up with a hash.
    super(scope, id);

    this.namespaceObject = new k8s.KubeNamespace(this, "namespace", { metadata: { name: NAME } });
    const metadata = { name: NAME, namespace: this.namespaceObject.name };

    this.deployment = new k8s.KubeDeployment(this, "deployment", {
      metadata,
      spec: {
        replicas: 1,
        selector: { matchLabels: LABELS },
        template: {
          metadata: { labels: LABELS },
          spec: {
            containers: [
              {
                name: NAME,
                image: "nginx/nginx-unprivileged:1.30.9-alpine-slim",
                ports: [{ containerPort: PORT }],
                readinessProbe: { httpGet: { path: "/", port: k8s.IntOrString.fromNumber(PORT) } },
                resources: {
                  requests: {
                    cpu: k8s.Quantity.fromString("10m"),
                    memory: k8s.Quantity.fromString("32Mi"),
                  },
                },
              },
            ],
          },
        },
      },
    });

    this.service = new k8s.KubeService(this, "service", {
      metadata,
      spec: {
        type: "ClusterIP",
        selector: LABELS,
        ports: [{ port: SERVICE_PORT, targetPort: k8s.IntOrString.fromNumber(PORT) }],
      },
    });

    // The load balancer controller is part of EKS Auto Mode, so there is nothing to install.
    this.ingressClass = new k8s.KubeIngressClass(this, "ingress-class", {
      metadata: { name: "alb" },
      spec: { controller: "eks.amazonaws.com/alb" },
    });

    this.ingress = new k8s.KubeIngress(this, "ingress", {
      metadata: {
        ...metadata,
        annotations: {
          "alb.ingress.kubernetes.io/scheme": "internet-facing",
          "alb.ingress.kubernetes.io/target-type": "ip",
          "alb.ingress.kubernetes.io/listen-ports": '[{"HTTP": 80}, {"HTTPS": 443}]',
          "alb.ingress.kubernetes.io/ssl-redirect": "443",
          "alb.ingress.kubernetes.io/certificate-arn": certificateArn,
        },
      },
      spec: {
        ingressClassName: this.ingressClass.name,
        rules: [
          {
            host,
            http: {
              paths: [
                {
                  path: "/",
                  pathType: "Prefix",
                  backend: {
                    service: { name: this.service.name, port: { number: SERVICE_PORT } },
                  },
                },
              ],
            },
          },
        ],
      },
    });
  }
}

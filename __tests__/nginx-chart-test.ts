import { App } from "cdk8s";
import { NginxChart } from "../stack/k8s/nginx-chart";

const HOST = "nginx.example.com";
const CERTIFICATE_ARN = "arn:aws:acm:ap-northeast-1:123456789012:certificate/example";

describe("NginxChart", () => {
  const chart = new NginxChart(new App(), "nginx", { host: HOST, certificateArn: CERTIFICATE_ARN });

  // toEqual on everything, so an extra object or setting fails too: it could cost money.
  it("has exactly these objects", () => {
    expect(chart.toJson()).toEqual([
      { apiVersion: "v1", kind: "Namespace", metadata: { name: "nginx" } },
      {
        apiVersion: "apps/v1",
        kind: "Deployment",
        metadata: { name: "nginx", namespace: "nginx" },
        spec: {
          replicas: 1,
          selector: { matchLabels: { app: "nginx" } },
          template: {
            metadata: { labels: { app: "nginx" } },
            spec: {
              containers: [
                {
                  name: "nginx",
                  image: "nginx/nginx-unprivileged:1.30.9-alpine-slim",
                  ports: [{ containerPort: 8080 }],
                  readinessProbe: { httpGet: { path: "/", port: 8080 } },
                  resources: { requests: { cpu: "10m", memory: "32Mi" } },
                },
              ],
            },
          },
        },
      },
      {
        apiVersion: "v1",
        kind: "Service",
        metadata: { name: "nginx", namespace: "nginx" },
        spec: {
          type: "ClusterIP",
          selector: { app: "nginx" },
          ports: [{ port: 80, targetPort: 8080 }],
        },
      },
      {
        apiVersion: "networking.k8s.io/v1",
        kind: "IngressClass",
        metadata: { name: "alb" },
        spec: { controller: "eks.amazonaws.com/alb" },
      },
      {
        apiVersion: "networking.k8s.io/v1",
        kind: "Ingress",
        metadata: {
          name: "nginx",
          namespace: "nginx",
          annotations: {
            "alb.ingress.kubernetes.io/scheme": "internet-facing",
            "alb.ingress.kubernetes.io/target-type": "ip",
            "alb.ingress.kubernetes.io/listen-ports": '[{"HTTP": 80}, {"HTTPS": 443}]',
            "alb.ingress.kubernetes.io/ssl-redirect": "443",
            "alb.ingress.kubernetes.io/certificate-arn": CERTIFICATE_ARN,
          },
        },
        spec: {
          ingressClassName: "alb",
          rules: [
            {
              host: HOST,
              http: {
                paths: [
                  {
                    path: "/",
                    pathType: "Prefix",
                    backend: { service: { name: "nginx", port: { number: 80 } } },
                  },
                ],
              },
            },
          ],
        },
      },
    ]);
  });

  describe("links", () => {
    const namespace = chart.namespaceObject.toJson();
    const deployment = chart.deployment.toJson();
    const service = chart.service.toJson();
    const ingressClass = chart.ingressClass.toJson();
    const ingress = chart.ingress.toJson();
    const [container] = deployment.spec.template.spec.containers;

    it("puts everything in the namespace that the chart creates", () => {
      for (const { metadata } of [deployment, service, ingress]) {
        expect(metadata.namespace).toBe(namespace.metadata.name);
      }
    });

    it("gives no namespace to the objects that can't have one", () => {
      for (const { metadata } of [namespace, ingressClass]) {
        expect(metadata).not.toHaveProperty("namespace");
      }
    });

    it("selects the pods", () => {
      const { labels } = deployment.spec.template.metadata;
      for (const selector of [deployment.spec.selector.matchLabels, service.spec.selector]) {
        expect(selector).not.toEqual({});
        expect(labels).toMatchObject(selector);
      }
    });

    it("leads from the Ingress through the Service to the container's port", () => {
      const backend = ingress.spec.rules[0].http.paths[0].backend.service;
      expect(backend.name).toBe(service.metadata.name);
      const port = service.spec.ports.find(
        ({ port }: { port: number }) => port === backend.port.number,
      );
      expect(port.targetPort).toBe(container.ports[0].containerPort);
      expect(container.readinessProbe.httpGet.port).toBe(container.ports[0].containerPort);
    });

    it("uses the IngressClass of the built-in controller", () => {
      expect(ingress.spec.ingressClassName).toBe(ingressClass.metadata.name);
      expect(ingressClass.spec.controller).toBe("eks.amazonaws.com/alb");
    });
  });
});

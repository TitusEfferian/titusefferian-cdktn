import { Testing } from "cdktn";
import { targetVersions } from "../cdktf.json";
import { EksStack } from "../stack/eks-stack";
import { NginxStack } from "../stack/nginx-stack";

const HOST = "nginx.titusefferian.dev";
const ZONE_ID = "Z0915032XZOAG0XGWHL5";

describe("NginxStack", () => {
  const create = (clusterEnabled: boolean, enabled: boolean) => {
    const app = Testing.app({ context: { targetVersions } }); // Testing doesn't read cdktf.json.
    const eks = new EksStack(app, "eks", { enabled: clusterEnabled, logs: true });
    return { eks, nginx: new NginxStack(app, "nginx", { eks, clusterEnabled, enabled }) };
  };
  const synth = (clusterEnabled: boolean, enabled: boolean) =>
    JSON.parse(Testing.synth(create(clusterEnabled, enabled).nginx, true));

  const aws = [{ region: "ap-northeast-1", allowed_account_ids: ["588497192517"] }];
  const cluster = { cluster: { name: "playground" } };
  const kubernetes = [
    {
      host: "${data.aws_eks_cluster.cluster.endpoint}",
      cluster_ca_certificate:
        "${base64decode(data.aws_eks_cluster.cluster.certificate_authority[0].data)}",
      exec: [
        {
          api_version: "client.authentication.k8s.io/v1beta1",
          command: "aws",
          args: [
            "eks",
            "get-token",
            "--cluster-name",
            "playground",
            "--region",
            "ap-northeast-1",
          ],
        },
      ],
    },
  ];
  const namespace = "${kubernetes_namespace_v1.namespace.metadata[0].name}";
  const validation = (attribute: string) =>
    `\${tolist(aws_acm_certificate.certificate.domain_validation_options).0.resource_record_${attribute}}`;

  const on = {
    provider: { aws, kubernetes },
    data: {
      aws_eks_cluster: cluster,
      aws_lb_hosted_zone_id: { "alb-zone": { load_balancer_type: "application" } },
    },
    resource: {
      aws_acm_certificate: {
        certificate: {
          domain_name: HOST,
          validation_method: "DNS",
          lifecycle: { create_before_destroy: true },
        },
      },
      aws_acm_certificate_validation: {
        "certificate-validation": {
          certificate_arn: "${aws_acm_certificate.certificate.arn}",
          validation_record_fqdns: ["${aws_route53_record.certificate-validation-record.fqdn}"],
        },
      },
      aws_route53_record: {
        "certificate-validation-record": {
          zone_id: ZONE_ID,
          name: validation("name"),
          type: validation("type"),
          ttl: 60,
          records: [validation("value")],
        },
        record: {
          zone_id: ZONE_ID,
          name: HOST,
          type: "A",
          alias: {
            name: "${kubernetes_ingress_v1.ingress.status[0].load_balancer[0].ingress[0].hostname}",
            zone_id: "${data.aws_lb_hosted_zone_id.alb-zone.id}",
            evaluate_target_health: false,
          },
        },
      },
      kubernetes_namespace_v1: { namespace: { metadata: [{ name: "nginx" }] } },
      kubernetes_deployment_v1: {
        deployment: {
          metadata: { name: "nginx", namespace },
          spec: {
            replicas: "1",
            selector: { match_labels: { app: "nginx" } },
            template: {
              metadata: { labels: { app: "nginx" } },
              spec: {
                container: [
                  {
                    name: "nginx",
                    image: "nginx/nginx-unprivileged:1.30.9-alpine-slim",
                    port: [{ container_port: 8080 }],
                    readiness_probe: { http_get: { path: "/", port: "8080" } },
                    resources: { requests: { cpu: "10m", memory: "32Mi" } },
                  },
                ],
              },
            },
          },
        },
      },
      kubernetes_service_v1: {
        service: {
          metadata: { name: "nginx", namespace },
          spec: {
            type: "ClusterIP",
            selector: "${kubernetes_deployment_v1.deployment.spec[0].selector[0].match_labels}",
            port: [{ port: 80, target_port: "8080" }],
          },
        },
      },
      kubernetes_ingress_class_v1: {
        "ingress-class": {
          metadata: { name: "alb" },
          spec: { controller: "eks.amazonaws.com/alb" },
        },
      },
      kubernetes_ingress_v1: {
        ingress: {
          wait_for_load_balancer: true,
          metadata: {
            name: "nginx",
            namespace,
            annotations: {
              "alb.ingress.kubernetes.io/scheme": "internet-facing",
              "alb.ingress.kubernetes.io/target-type": "ip",
              "alb.ingress.kubernetes.io/listen-ports": '[{"HTTP": 80}, {"HTTPS": 443}]',
              "alb.ingress.kubernetes.io/ssl-redirect": "443",
              "alb.ingress.kubernetes.io/certificate-arn":
                "${aws_acm_certificate_validation.certificate-validation.certificate_arn}",
            },
          },
          spec: {
            ingress_class_name: "${kubernetes_ingress_class_v1.ingress-class.metadata[0].name}",
            rule: [
              {
                host: HOST,
                http: {
                  path: [
                    {
                      path: "/",
                      path_type: "Prefix",
                      backend: {
                        service: {
                          name: "${kubernetes_service_v1.service.metadata[0].name}",
                          port: {
                            number: "${kubernetes_service_v1.service.spec[0].port[0].port}",
                          },
                        },
                      },
                    },
                  ],
                },
              },
            ],
          },
        },
      },
    },
  };

  // toEqual on everything, so an extra resource or setting fails too: it could cost money.
  it.each([
    ["on", true, true, on],
    // Without the provider, Terraform couldn't delete what is still on the cluster.
    [
      "off: only the way to the cluster is left",
      true,
      false,
      { provider: { aws, kubernetes }, data: { aws_eks_cluster: cluster } },
    ],
    ["off, without a cluster", false, false, { provider: { aws } }],
  ])("%s (EKS_ENABLED = %s, NGINX_ENABLED = %s)", (_name, clusterEnabled, enabled, expected) => {
    const { terraform, ...blocks } = synth(clusterEnabled, enabled);
    expect(blocks).toEqual(expected);
  });

  it("refuses nginx without a cluster, and names both toggles", () => {
    expect(() => create(false, true)).toThrow(/NGINX_ENABLED.*EKS_ENABLED/);
  });

  it("keeps the same state in every step, or there would be nothing to destroy", () => {
    const { backend } = synth(true, true).terraform;
    expect(backend.s3.key).toBe("nginx/terraform.tfstate");
    expect(synth(true, false).terraform.backend).toEqual(backend);
    expect(synth(false, false).terraform.backend).toEqual(backend);
  });

  // Compared with "on" itself, so a provider added only there fails: its resources need it to go.
  it("keeps the providers when nginx is switched off, or Terraform couldn't delete it", () => {
    const on = synth(true, true);
    const off = synth(true, false);
    expect(off.provider).toEqual(on.provider);
    expect(off.terraform).toEqual(on.terraform);
  });

  // cdktn deploys in this order, also when it destroys.
  it.each([
    ["nginx after a cluster that stays", true, true],
    ["nginx after the cluster, which may be new", true, false],
    ["the cluster after nginx, so it stays if nginx can't be deleted", false, false],
  ])("deploys %s (EKS_ENABLED = %s, NGINX_ENABLED = %s)", (_name, clusterEnabled, enabled) => {
    const { eks, nginx } = create(clusterEnabled, enabled);
    expect(nginx.dependencies.map(String)).toEqual(clusterEnabled ? ["eks"] : []);
    expect(eks.dependencies.map(String)).toEqual(clusterEnabled ? [] : ["nginx"]);
  });

  describe("links", () => {
    const { resource } = synth(true, true);

    /** Follows references to other resources until it finds a value, or one AWS will fill in. */
    function follow(value: any): any {
      const reference = /^\$\{(\w+)\.([\w-]+)\.([\w.[\]]+)\}$/.exec(value);
      if (!reference) return value;
      const [, type, id, path] = reference;
      let found = resource[type][id];
      for (const key of path.split(/[.[\]]+/)) {
        // Terraform numbers a single block too, but in the JSON it isn't in a list.
        if (key === "0" && !Array.isArray(found)) continue;
        found = found?.[key];
      }
      return found === undefined ? value : follow(found);
    }

    const deployment = resource.kubernetes_deployment_v1.deployment;
    const service = resource.kubernetes_service_v1.service;
    const ingress = resource.kubernetes_ingress_v1.ingress;
    const [container] = deployment.spec.template.spec.container;
    const [rule] = ingress.spec.rule;

    it("puts everything in the namespace that the stack creates", () => {
      const [{ name }] = resource.kubernetes_namespace_v1.namespace.metadata;
      for (const { metadata } of [deployment, service, ingress]) {
        expect(follow(metadata.namespace)).toBe(name);
      }
    });

    it("selects the pods", () => {
      const { labels } = deployment.spec.template.metadata;
      for (const selector of [deployment.spec.selector.match_labels, service.spec.selector]) {
        expect(follow(selector)).not.toEqual({});
        expect(labels).toMatchObject(follow(selector));
      }
    });

    it("leads from the Ingress through the Service to the container's port", () => {
      const backend = rule.http.path[0].backend.service;
      expect(follow(backend.name)).toBe(service.metadata.name);
      const port = service.spec.port.find(
        ({ port }: { port: number }) => port === follow(backend.port.number),
      );
      expect(Number(port.target_port)).toBe(container.port[0].container_port);
      expect(Number(container.readiness_probe.http_get.port)).toBe(
        container.port[0].container_port,
      );
    });

    it("uses the IngressClass of the built-in controller", () => {
      const ingressClass = resource.kubernetes_ingress_class_v1["ingress-class"];
      expect(follow(ingress.spec.ingress_class_name)).toBe(ingressClass.metadata.name);
      expect(ingressClass.spec.controller).toBe("eks.amazonaws.com/alb");
    });

    it("uses one name for the host, the certificate and the record", () => {
      expect(rule.host).toBe(resource.aws_acm_certificate.certificate.domain_name);
      expect(rule.host).toBe(resource.aws_route53_record.record.name);
    });

    it("waits for the validated certificate", () => {
      const arn = ingress.metadata.annotations["alb.ingress.kubernetes.io/certificate-arn"];
      expect(arn).toMatch(/^\$\{aws_acm_certificate_validation\./);
      expect(follow(arn)).toBe("${aws_acm_certificate.certificate.arn}");
    });
  });
});

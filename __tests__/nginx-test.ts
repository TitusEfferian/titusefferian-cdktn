import { App as K8sApp } from "cdk8s";
import { Testing } from "cdktn";
import { targetVersions } from "../cdktf.json";
import { NginxChart } from "../stack/k8s/nginx-chart";
import { EksStack } from "../stack/aws/eks-stack";
import { NginxStack } from "../stack/k8s/nginx-stack";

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
  // Its content is tested in nginx-chart-test.ts. The ARN makes the Ingress wait for a valid
  // certificate.
  const chart = new NginxChart(new K8sApp(), "nginx", {
    host: HOST,
    certificateArn: "${aws_acm_certificate_validation.certificate-validation.certificate_arn}",
  });
  const validation = (attribute: string) =>
    `\${tolist(aws_acm_certificate.certificate.domain_validation_options).0.resource_record_${attribute}}`;

  const on = {
    provider: { aws, kubernetes },
    data: {
      aws_eks_cluster: cluster,
      aws_lb_hosted_zone_id: { "alb-zone": { load_balancer_type: "application" } },
      kubernetes_ingress_v1: {
        "live-ingress": {
          metadata: { name: "nginx", namespace: "nginx" },
          depends_on: ["kubernetes_manifest.ingress"],
        },
      },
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
            name: "${data.kubernetes_ingress_v1.live-ingress.status[0].load_balancer[0].ingress[0].hostname}",
            zone_id: "${data.aws_lb_hosted_zone_id.alb-zone.id}",
            evaluate_target_health: false,
          },
        },
      },
      // The IDs are Terraform addresses, so changing one would delete a live object. depends_on
      // makes Terraform delete the Ingress, and with it the load balancer, before the others.
      kubernetes_manifest: {
        namespace: { manifest: chart.namespaceObject.toJson() },
        deployment: {
          manifest: chart.deployment.toJson(),
          depends_on: ["kubernetes_manifest.namespace"],
        },
        service: {
          manifest: chart.service.toJson(),
          depends_on: ["kubernetes_manifest.namespace", "kubernetes_manifest.deployment"],
        },
        "ingress-class": { manifest: chart.ingressClass.toJson() },
        ingress: {
          manifest: chart.ingress.toJson(),
          depends_on: [
            "kubernetes_manifest.namespace",
            "kubernetes_manifest.service",
            "kubernetes_manifest.ingress-class",
          ],
          wait: { fields: { "status.loadBalancer.ingress[0].hostname": ".+" } },
          timeouts: { create: "20m", update: "20m", delete: "20m" },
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
    const ingress = resource.kubernetes_manifest.ingress.manifest;

    it("uses one name for the host, the certificate and the record", () => {
      expect(ingress.spec.rules.map(({ host }: { host: string }) => host)).toEqual([HOST]);
      expect(resource.aws_acm_certificate.certificate.domain_name).toBe(HOST);
      expect(resource.aws_route53_record.record.name).toBe(HOST);
    });

    it("waits for the validated certificate", () => {
      expect(ingress.metadata.annotations["alb.ingress.kubernetes.io/certificate-arn"]).toBe(
        "${aws_acm_certificate_validation.certificate-validation.certificate_arn}",
      );
    });
  });
});

import { TerraformOutput, Testing } from "cdktn";
import { targetVersions } from "../cdktf.json";
import { AwsStack } from "../stack/aws/aws-stack";
import { EksStack } from "../stack/aws/eks-stack";
import { aliasRecord, connectToCluster, validatedCertificate } from "../stack/k8s/workload";

const HOST = "web.example.com";
const ZONE_ID = "Z0915032XZOAG0XGWHL5";

// nginx-test.ts and nifi-test.ts test this code in the real stacks. The stacks here are neither of
// them, so a name that only fits one of those fails.
describe("workload", () => {
  const create = (clusterEnabled: boolean, enabled: boolean) => {
    const app = Testing.app({ context: { targetVersions } }); // Testing doesn't read cdktf.json.
    const eks = new EksStack(app, "eks", { enabled: clusterEnabled, logs: true });
    const [web, api] = ["web", "api"].map((id) => {
      const stack = new AwsStack(app, id);
      connectToCluster(stack, "NIFI_ENABLED", { eks, clusterEnabled, enabled });
      return stack;
    });
    return { eks, web, api };
  };
  const synth = (stack: AwsStack) => {
    const { terraform, ...blocks } = JSON.parse(Testing.synth(stack, true));
    return blocks;
  };

  describe("connectToCluster", () => {
    const aws = [{ region: "ap-northeast-1", allowed_account_ids: ["588497192517"] }];

    // Without the provider, Terraform couldn't delete what a workload leaves behind.
    it.each([
      ["on", true],
      ["off", false],
    ])("gives a workload that is %s a way to the cluster", (_name, enabled) => {
      expect(synth(create(true, enabled).web)).toEqual({
        provider: {
          aws,
          kubernetes: [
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
          ],
        },
        data: { aws_eks_cluster: { cluster: { name: "playground" } } },
      });
    });

    // It would look up a cluster that isn't there, and fail.
    it("adds nothing without a cluster", () => {
      expect(synth(create(false, false).web)).toEqual({ provider: { aws } });
    });

    it("says which switch to change when the cluster is missing", () => {
      expect(() => create(false, true)).toThrow(
        "NIFI_ENABLED needs EKS_ENABLED: web can't run without the cluster.",
      );
    });

    // cdktn deploys in this order, also when it destroys.
    it.each([
      ["before every workload while it's on", true],
      ["after every workload when it goes, so it stays if one can't be deleted", false],
    ])("deploys the cluster %s", (_name, clusterEnabled) => {
      const { eks, web, api } = create(clusterEnabled, false);
      expect(eks.dependencies.map(String)).toEqual(clusterEnabled ? [] : ["web", "api"]);
      for (const { dependencies } of [web, api]) {
        expect(dependencies.map(String)).toEqual(clusterEnabled ? ["eks"] : []);
      }
    });
  });

  // The IDs are Terraform addresses in every workload, so changing one would replace a live object.
  it("gives the ARN of a certificate only when it's valid, or the load balancer refuses it", () => {
    const { web } = create(true, true);
    new TerraformOutput(web, "arn", { value: validatedCertificate(web, HOST) });

    const { output, resource } = synth(web);
    expect(output.arn.value).toBe(
      "${aws_acm_certificate_validation.certificate-validation.certificate_arn}",
    );
    const validation = (attribute: string) =>
      `\${tolist(aws_acm_certificate.certificate.domain_validation_options).0.resource_record_${attribute}}`;
    expect(resource).toEqual({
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
      },
    });
  });

  it("points the name at the load balancer that the Ingress has now", () => {
    const { web } = create(true, true);
    aliasRecord(web, HOST, { metadata: { name: "ingress", namespace: "web" } });

    const { data, resource } = synth(web);
    expect(data).toEqual({
      aws_eks_cluster: { cluster: { name: "playground" } },
      aws_lb_hosted_zone_id: { "alb-zone": { load_balancer_type: "application" } },
      kubernetes_ingress_v1: {
        "live-ingress": { metadata: { name: "ingress", namespace: "web" } },
      },
    });
    expect(resource).toEqual({
      aws_route53_record: {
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
    });
  });
});

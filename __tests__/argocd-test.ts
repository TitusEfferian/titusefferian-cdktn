import { Testing } from "cdktn";
import { targetVersions } from "../cdktf.json";
import { EksStack } from "../stack/aws/eks-stack";
import { ArgocdStack } from "../stack/k8s/argocd-stack";

describe("ArgocdStack", () => {
  const create = (clusterEnabled: boolean, enabled: boolean) => {
    const app = Testing.app({ context: { targetVersions } }); // Testing doesn't read cdktf.json.
    const eks = new EksStack(app, "eks", { enabled: clusterEnabled, logs: true });
    return { eks, argocd: new ArgocdStack(app, "argocd", { eks, clusterEnabled, enabled }) };
  };
  const synth = (clusterEnabled: boolean, enabled: boolean) =>
    JSON.parse(Testing.synth(create(clusterEnabled, enabled).argocd, true));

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
          args: ["eks", "get-token", "--cluster-name", "playground", "--region", "ap-northeast-1"],
        },
      ],
    },
  ];
  const time = [{}];

  const on = {
    provider: { aws, kubernetes, time },
    data: { aws_eks_cluster: cluster },
    // No setting for the role's name: with a fixed one, turning Argo CD off and on again breaks it.
    module: {
      capability: {
        source: "terraform-aws-modules/eks/aws//modules/capability",
        version: "21.31.0",
        name: "argocd",
        type: "ARGOCD",
        cluster_name: "playground",
        configuration: {
          argo_cd: {
            namespace: "argocd",
            aws_idc: { idc_instance_arn: "arn:aws:sso:::instance/ssoins-77584f0bccdb27d7" },
            rbac_role_mapping: [
              {
                role: "ADMIN",
                identity: [{ id: "47147ae8-6011-7037-1beb-8028a3d30990", type: "SSO_USER" }],
              },
            ],
          },
        },
      },
    },
    // Both need what EKS creates with the capability: the role's access entry and the namespace.
    resource: {
      aws_eks_access_policy_association: {
        "cluster-admin": {
          cluster_name: "playground",
          principal_arn: "${module.capability.iam_role_arn}",
          policy_arn: "arn:aws:eks::aws:cluster-access-policy/AmazonEKSClusterAdminPolicy",
          access_scope: { type: "cluster" },
          depends_on: ["module.capability"],
        },
      },
      kubernetes_secret_v1: {
        "in-cluster": {
          metadata: {
            name: "in-cluster",
            namespace: "argocd",
            labels: { "argocd.argoproj.io/secret-type": "cluster" },
          },
          data: {
            name: "in-cluster",
            server: "arn:aws:eks:ap-northeast-1:588497192517:cluster/playground",
            project: "default",
          },
          depends_on: ["module.capability"],
        },
      },
    },
  };

  // toEqual on everything, so an extra resource or setting fails too: it could cost money.
  it.each([
    ["on", true, true, on],
    // Without the providers, Terraform couldn't delete what is still there.
    [
      "off: only the way to the cluster is left",
      true,
      false,
      { provider: { aws, kubernetes, time }, data: { aws_eks_cluster: cluster } },
    ],
    ["off, without a cluster", false, false, { provider: { aws, time } }],
  ])("%s (EKS_ENABLED = %s, ARGOCD_ENABLED = %s)", (_name, clusterEnabled, enabled, expected) => {
    const { terraform, ...blocks } = synth(clusterEnabled, enabled);
    expect(blocks).toEqual(expected);
  });

  it("refuses Argo CD without a cluster, and names both toggles", () => {
    expect(() => create(false, true)).toThrow(/ARGOCD_ENABLED.*EKS_ENABLED/);
  });

  it("keeps the same state in every step, or there would be nothing to destroy", () => {
    const { backend } = synth(true, true).terraform;
    expect(backend.s3.key).toBe("argocd/terraform.tfstate");
    expect(synth(true, false).terraform.backend).toEqual(backend);
    expect(synth(false, false).terraform.backend).toEqual(backend);
  });

  // Compared with "on" itself, so a provider added only there fails: its resources need it to go.
  it("keeps the providers when Argo CD is switched off, or Terraform couldn't delete it", () => {
    const on = synth(true, true);
    const off = synth(true, false);
    expect(off.provider).toEqual(on.provider);
    expect(off.terraform).toEqual(on.terraform);
  });

  // cdktn deploys in this order, also when it destroys. EKS doesn't delete a cluster that still
  // has a capability.
  it.each([
    ["Argo CD after a cluster that stays", true, true],
    ["Argo CD after the cluster, which may be new", true, false],
    ["the cluster after Argo CD, so it stays if Argo CD can't be deleted", false, false],
  ])("deploys %s (EKS_ENABLED = %s, ARGOCD_ENABLED = %s)", (_name, clusterEnabled, enabled) => {
    const { eks, argocd } = create(clusterEnabled, enabled);
    expect(argocd.dependencies.map(String)).toEqual(clusterEnabled ? ["eks"] : []);
    expect(eks.dependencies.map(String)).toEqual(clusterEnabled ? [] : ["argocd"]);
  });
});

import { App as K8sApp } from "cdk8s";
import { Testing } from "cdktn";
import { targetVersions } from "../cdktf.json";
import { EksStack } from "../stack/aws/eks-stack";
import { NifiChart } from "../stack/k8s/nifi-chart";
import { NifiStack } from "../stack/k8s/nifi-stack";

const HOST = "nifi.titusefferian.dev";
const ZONE_ID = "Z0915032XZOAG0XGWHL5";

describe("NifiStack", () => {
  const create = (clusterEnabled: boolean, enabled: boolean) => {
    const app = Testing.app({ context: { targetVersions } }); // Testing doesn't read cdktf.json.
    const eks = new EksStack(app, "eks", { enabled: clusterEnabled, logs: true });
    return { eks, nifi: new NifiStack(app, "nifi", { eks, clusterEnabled, enabled }) };
  };
  const synth = (clusterEnabled: boolean, enabled: boolean) =>
    JSON.parse(Testing.synth(create(clusterEnabled, enabled).nifi, true));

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
  const [tls, time] = [[{}], [{}]];

  // Its content is tested in nifi-chart-test.ts. The ARN makes the Ingress wait for a valid
  // certificate.
  const chart = new NifiChart(new K8sApp(), "nifi", {
    host: HOST,
    region: "ap-northeast-1",
    certificateArn: "${aws_acm_certificate_validation.certificate-validation.certificate_arn}",
    nodeCertificate: "${tls_self_signed_cert.node-certificate.cert_pem}",
  });
  const validation = (attribute: string) =>
    `\${tolist(aws_acm_certificate.certificate.domain_validation_options).0.resource_record_${attribute}}`;

  // Without a window of 0 days, AWS keeps the name for 30 days, and turning NiFi on again fails.
  const secret = {
    source: "terraform-aws-modules/secrets-manager/aws",
    version: "2.2.0",
    recovery_window_in_days: 0,
  };
  // The image writes these with sed, which would change other special characters.
  const random = { ...secret, create_random_password: true, random_password_override_special: "_" };

  const on = {
    provider: { aws, kubernetes, tls, time },
    data: {
      aws_eks_cluster: cluster,
      aws_lb_hosted_zone_id: { "alb-zone": { load_balancer_type: "application" } },
      kubernetes_ingress_v1: {
        "live-ingress": {
          metadata: { name: "nifi", namespace: "nifi" },
          depends_on: ["kubernetes_manifest.ingress"],
        },
      },
    },
    ephemeral: { tls_private_key: { key: { algorithm: "RSA" } } },
    module: {
      "admin-password": { ...random, name: "nifi/admin-password" },
      "sensitive-props-key": { ...random, name: "nifi/sensitive-props-key" },
      "node-key": {
        ...secret,
        name: "nifi/node-key",
        secret_string_wo: "${ephemeral.tls_private_key.key.private_key_pem_pkcs8}",
        secret_string_wo_version: "1",
      },
      "pod-role": {
        source: "terraform-aws-modules/iam/aws//modules/iam-role",
        version: "6.12.0",
        name: "nifi",
        use_name_prefix: false,
        trust_policy_permissions: {
          PodIdentity: {
            actions: ["sts:AssumeRole", "sts:TagSession"],
            principals: [{ type: "Service", identifiers: ["pods.eks.amazonaws.com"] }],
          },
        },
        create_inline_policy: true,
        inline_policy_permissions: {
          ReadSecrets: {
            actions: ["secretsmanager:GetSecretValue"],
            resources: [
              "${module.admin-password.secret_arn}",
              "${module.sensitive-props-key.secret_arn}",
              "${module.node-key.secret_arn}",
            ],
          },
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
      aws_eks_pod_identity_association: {
        "pod-identity": {
          cluster_name: "playground",
          namespace: "nifi",
          service_account: "nifi",
          role_arn: "${module.pod-role.arn}",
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
      // A pod that is made before AWS knows the association never gets access to the secrets.
      time_sleep: {
        "pod-identity-ready": {
          create_duration: "30s",
          depends_on: ["aws_eks_pod_identity_association.pod-identity"],
        },
      },
      // If saving the key fails, there is no certificate yet either. The next run then makes both
      // again, so they always belong together. Raise KEY_VERSION when you change something here.
      tls_self_signed_cert: {
        "node-certificate": {
          private_key_pem_wo: "${ephemeral.tls_private_key.key.private_key_pem}",
          private_key_pem_wo_version: 1,
          subject: [{ common_name: "nifi" }],
          dns_names: [HOST, "*.nifi-nodes.nifi.svc.cluster.local"],
          validity_period_hours: 87_600,
          allowed_uses: ["digital_signature", "key_encipherment", "server_auth", "client_auth"],
          depends_on: ["module.node-key"],
        },
      },
      // The IDs are Terraform addresses, so changing one would delete a live object. depends_on
      // makes Terraform delete the Ingress, and with it the load balancer, before its class and
      // namespace. The StorageClass goes after the namespace, because the volumes go with that.
      kubernetes_manifest: {
        "storage-class": { manifest: chart.storageClass.toJson() },
        namespace: {
          manifest: chart.namespaceObject.toJson(),
          depends_on: ["kubernetes_manifest.storage-class"],
        },
        "service-account": {
          manifest: chart.serviceAccount.toJson(),
          depends_on: ["kubernetes_manifest.namespace"],
        },
        permissions: {
          manifest: chart.role.toJson(),
          depends_on: ["kubernetes_manifest.namespace"],
        },
        "role-binding": {
          manifest: chart.roleBinding.toJson(),
          depends_on: ["kubernetes_manifest.namespace"],
        },
        // A new certificate isn't known yet when Terraform plans. Without computed_fields the
        // provider then stops the deploy, because the value differs from the plan.
        config: {
          manifest: chart.config.toJson(),
          computed_fields: ["data"],
          depends_on: ["kubernetes_manifest.namespace"],
        },
        nodes: {
          manifest: chart.nodes.toJson(),
          depends_on: ["kubernetes_manifest.namespace"],
        },
        "stateful-set": {
          manifest: chart.statefulSet.toJson(),
          depends_on: [
            "time_sleep.pod-identity-ready",
            "module.admin-password",
            "module.sensitive-props-key",
            "module.node-key",
            "kubernetes_manifest.storage-class",
            "kubernetes_manifest.service-account",
            "kubernetes_manifest.role-binding",
            "kubernetes_manifest.config",
            "kubernetes_manifest.nodes",
            "kubernetes_manifest.namespace",
          ],
        },
        "disruption-budget": {
          manifest: chart.disruptionBudget.toJson(),
          depends_on: ["kubernetes_manifest.namespace"],
        },
        web: {
          manifest: chart.service.toJson(),
          depends_on: ["kubernetes_manifest.namespace"],
        },
        "alb-class": { manifest: chart.ingressClass.toJson() },
        ingress: {
          manifest: chart.ingress.toJson(),
          depends_on: [
            "kubernetes_manifest.namespace",
            "kubernetes_manifest.web",
            "kubernetes_manifest.alb-class",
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
    // Without the providers, Terraform couldn't delete what is still there.
    [
      "off: only the way to the cluster is left",
      true,
      false,
      { provider: { aws, kubernetes, tls, time }, data: { aws_eks_cluster: cluster } },
    ],
    ["off, without a cluster", false, false, { provider: { aws, tls, time } }],
  ])("%s (EKS_ENABLED = %s, NIFI_ENABLED = %s)", (_name, clusterEnabled, enabled, expected) => {
    const { terraform, ...blocks } = synth(clusterEnabled, enabled);
    expect(blocks).toEqual(expected);
  });

  it("refuses NiFi without a cluster, and names both toggles", () => {
    expect(() => create(false, true)).toThrow(/NIFI_ENABLED.*EKS_ENABLED/);
  });

  it("keeps the same state in every step, or there would be nothing to destroy", () => {
    const { backend } = synth(true, true).terraform;
    expect(backend.s3.key).toBe("nifi/terraform.tfstate");
    expect(synth(true, false).terraform.backend).toEqual(backend);
    expect(synth(false, false).terraform.backend).toEqual(backend);
  });

  // Compared with "on" itself, so a provider added only there fails: its resources need it to go.
  it("keeps the providers when NiFi is switched off, or Terraform couldn't delete it", () => {
    const on = synth(true, true);
    const off = synth(true, false);
    expect(off.provider).toEqual(on.provider);
    expect(off.terraform).toEqual(on.terraform);
  });

  // cdktn deploys in this order, also when it destroys.
  it.each([
    ["NiFi after a cluster that stays", true, true],
    ["NiFi after the cluster, which may be new", true, false],
    ["the cluster after NiFi, so it stays if NiFi can't be deleted", false, false],
  ])("deploys %s (EKS_ENABLED = %s, NIFI_ENABLED = %s)", (_name, clusterEnabled, enabled) => {
    const { eks, nifi } = create(clusterEnabled, enabled);
    expect(nifi.dependencies.map(String)).toEqual(clusterEnabled ? ["eks"] : []);
    expect(eks.dependencies.map(String)).toEqual(clusterEnabled ? [] : ["nifi"]);
  });

  describe("links", () => {
    const { resource, module } = synth(true, true);
    const objects = resource.kubernetes_manifest;
    const ingress = objects.ingress.manifest;
    const pod = objects["stateful-set"].manifest.spec.template.spec;
    const { dns_names } = resource.tls_self_signed_cert["node-certificate"];
    const env = (name: string) =>
      pod.containers[0].env.find((variable: { name: string }) => variable.name === name).value;

    it("uses one name for the host, both certificates, the record and NiFi itself", () => {
      expect(ingress.spec.rules.map(({ host }: { host: string }) => host)).toEqual([HOST]);
      expect(resource.aws_acm_certificate.certificate.domain_name).toBe(HOST);
      expect(resource.aws_route53_record.record.name).toBe(HOST);
      expect(env("NIFI_WEB_PROXY_HOST")).toBe(`${HOST}:443`);
      expect(dns_names).toContain(HOST); // NiFi refuses requests for a name that isn't in there.
    });

    it("has every node's own name in the node certificate, or they don't trust each other", () => {
      const names = ["NIFI_WEB_HTTPS_HOST", "NIFI_CLUSTER_ADDRESS", "NIFI_REMOTE_INPUT_HOST"];
      for (const name of names) expect(dns_names).toContain(env(name).replace("$(POD_NAME)", "*"));
    });

    // Terraform makes another key in every run, so both have to be written in the same one.
    it("makes the node certificate and its key together", () => {
      const { private_key_pem_wo_version } = resource.tls_self_signed_cert["node-certificate"];
      expect(module["node-key"].secret_string_wo_version).toBe(`${private_key_pem_wo_version}`);
    });

    it("waits for the validated certificate", () => {
      expect(ingress.metadata.annotations["alb.ingress.kubernetes.io/certificate-arn"]).toBe(
        "${aws_acm_certificate_validation.certificate-validation.certificate_arn}",
      );
    });

    it("lets the pods read exactly the secrets that they fetch", () => {
      const fetched = [...pod.initContainers[0].command[2].matchAll(/--secret-id (\S+)/g)];
      const { resources } = module["pod-role"].inline_policy_permissions.ReadSecrets;
      const allowed = resources.map((arn: string) => {
        const id = arn.match(/^\$\{module\.(.+)\.secret_arn\}$/)?.[1] ?? "";
        return module[id].name;
      });
      expect(allowed).toEqual(fetched.map(([, name]) => name));
    });

    it("gives the role to the pods", () => {
      const { namespace, service_account } =
        resource.aws_eks_pod_identity_association["pod-identity"];
      expect(namespace).toBe(objects["stateful-set"].manifest.metadata.namespace);
      expect(service_account).toBe(pod.serviceAccountName);
    });

    // cdktn would log service-account as "service (service)-account". ci/report.ts drops that line.
    it("gives no resource an ID that starts with another one's", () => {
      for (const resources of Object.values<object>(resource)) {
        const ids = Object.keys(resources);
        for (const id of ids) {
          expect(ids.filter((other) => other.startsWith(`${id}-`))).toEqual([]);
        }
      }
    });

    // Terraform reads every ${...} and %{...} as its own, also in a shell script.
    it("has only these two values from Terraform in the Kubernetes objects", () => {
      const templates = JSON.stringify(objects).match(/[$%]\{[^}]*\}/g);
      expect(templates?.sort()).toEqual([
        "${aws_acm_certificate_validation.certificate-validation.certificate_arn}",
        "${tls_self_signed_cert.node-certificate.cert_pem}",
      ]);
    });
  });

  // This repo is public, and so is the plan in the PR comment. The state is not the place either.
  describe("secrets", () => {
    const NAME = /(password|credentials|token|secret(_string)?|(private|props)_key(_pem)?)(_wo)?$/i;
    const TEXT = /PRIVATE KEY-----|\$2[aby]\$/; // A key, or the hash of a password.
    const KEPT_IN_STATE = [
      "resource.random_password",
      "resource.tls_private_key",
      "resource.kubernetes_secret",
      "resource.kubernetes_secret_v1",
      "data.aws_secretsmanager_secret_version",
    ];

    /** Returns only the places, because the log of a failed test is public too. */
    function leaks(value: unknown, path: string[] = []): string[] {
      const place = path.join(".");
      if (typeof value === "string") {
        const name = path[path.length - 1];
        const writeOnly = name.endsWith("_wo") && value.startsWith("${ephemeral.");
        return (NAME.test(name) && !writeOnly) || TEXT.test(value) ? [place] : [];
      }
      if (typeof value !== "object" || value === null) return [];
      if (KEPT_IN_STATE.includes(place)) return [place];
      const { kind, name, value: text } = value as Record<string, unknown>;
      if (kind === "Secret") return [place];
      if (typeof name === "string" && NAME.test(name) && text !== undefined) return [place];
      return Object.entries(value).flatMap(([key, child]) => leaks(child, [...path, key]));
    }

    it("shows none", () => {
      expect(leaks(synth(true, true))).toEqual([]);
    });

    it.each([
      ["a value", { secret_string: "s3cr3t" }],
      ["a value from the state", { secret_string_wo: "${random_password.admin.result}" }],
      ["a value that the plan shows", { secret_string: "${ephemeral.random_password.a.result}" }],
      ["an environment variable", { env: [{ name: "CREDENTIALS_PASSWORD", value: "s3cr3t" }] }],
      ["a private key", { data: { "node.crt": "-----BEGIN PRIVATE KEY-----" } }],
      ["a password's hash", { data: { login: "$2b$12$s3cr3t" } }],
      ["a Kubernetes Secret", { manifest: { kind: "Secret", data: {} } }],
      ["a key that Terraform keeps", { resource: { tls_private_key: { key: {} } } }],
      ["a secret that Terraform reads", { data: { aws_secretsmanager_secret_version: {} } }],
    ])("would notice %s", (_name, stack) => {
      expect(leaks(stack)).toHaveLength(1);
    });
  });
});

import { join } from "node:path";
import { App as K8sApp, Yaml } from "cdk8s";
import { Testing } from "cdktn";
import { targetVersions } from "../cdktf.json";
import { EksStack } from "../stack/aws/eks-stack";
import { ArgocdStack } from "../stack/k8s/argocd-stack";
import { NifiTerraformChart } from "../stack/k8s/nifi-chart";
import { NifiStack } from "../stack/k8s/nifi-stack";

const HOST = "nifi.titusefferian.dev";
const ZONE_ID = "Z0915032XZOAG0XGWHL5";

describe("NifiStack", () => {
  const create = (clusterEnabled: boolean, argocdEnabled: boolean, enabled: boolean) => {
    const app = Testing.app({ context: { targetVersions } }); // Testing doesn't read cdktf.json.
    const eks = new EksStack(app, "eks", { enabled: clusterEnabled, logs: true });
    const argocd = new ArgocdStack(app, "argocd", { eks, clusterEnabled, enabled: argocdEnabled });
    const options = { eks, argocd, clusterEnabled, argocdEnabled, enabled };
    return { eks, argocd, nifi: new NifiStack(app, "nifi", options) };
  };
  const synth = (clusterEnabled: boolean, argocdEnabled: boolean, enabled: boolean) =>
    JSON.parse(Testing.synth(create(clusterEnabled, argocdEnabled, enabled).nifi, true));
  // What Argo CD deploys. nifi-manifests-test.ts checks that it's what the code makes.
  const deployed = Yaml.load(join(__dirname, "../manifests/nifi/nifi.yaml"));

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
  const chart = new NifiTerraformChart(new K8sApp(), "nifi", {
    host: HOST,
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
      // makes Terraform delete the Ingress, and with it the load balancer, before its class. Then
      // Argo CD deletes the pods, before their namespace goes. The StorageClass goes after the
      // namespace, because the volumes go with that.
      kubernetes_manifest: {
        "storage-class": { manifest: chart.storageClass.toJson() },
        namespace: {
          manifest: chart.namespaceObject.toJson(),
          depends_on: ["kubernetes_manifest.storage-class"],
        },
        // A new certificate isn't known yet when Terraform plans. Without computed_fields the
        // provider then stops the deploy, because the value differs from the plan.
        config: {
          manifest: chart.config.toJson(),
          computed_fields: ["data"],
          depends_on: ["kubernetes_manifest.namespace"],
        },
        // No status.sync.status or health here: NiFi needs longer than a sync may take. The
        // finalizer makes Argo CD delete NiFi with the Application. Without prune, removing a file
        // by mistake deletes nothing.
        application: {
          manifest: {
            apiVersion: "argoproj.io/v1alpha1",
            kind: "Application",
            metadata: {
              name: "nifi",
              namespace: "argocd",
              finalizers: ["resources-finalizer.argocd.argoproj.io"],
            },
            spec: {
              project: "default",
              source: {
                repoURL: "https://github.com/TitusEfferian/titusefferian-cdktn.git",
                targetRevision: "main",
                path: "manifests/nifi",
              },
              destination: { name: "in-cluster", namespace: "nifi" },
              syncPolicy: { automated: { selfHeal: true } },
            },
          },
          depends_on: [
            "time_sleep.pod-identity-ready",
            "module.admin-password",
            "module.sensitive-props-key",
            "module.node-key",
            "kubernetes_manifest.storage-class",
            "kubernetes_manifest.namespace",
            "kubernetes_manifest.config",
          ],
          wait: { fields: { "status.operationState.phase": "^Succeeded$" } },
          timeouts: { create: "20m", update: "20m", delete: "20m" },
        },
        "alb-class": { manifest: chart.ingressClass.toJson() },
        ingress: {
          manifest: chart.ingress.toJson(),
          depends_on: [
            "kubernetes_manifest.namespace",
            "kubernetes_manifest.application",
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
    ["on", true, true, true, on],
    // Without the providers, Terraform couldn't delete what is still there.
    [
      "off: only the way to the cluster is left",
      true,
      true,
      false,
      { provider: { aws, kubernetes, tls, time }, data: { aws_eks_cluster: cluster } },
    ],
    [
      "off together with Argo CD: the same",
      true,
      false,
      false,
      { provider: { aws, kubernetes, tls, time }, data: { aws_eks_cluster: cluster } },
    ],
    ["off, without a cluster", false, false, false, { provider: { aws, tls, time } }],
  ])(
    "%s (EKS_ENABLED = %s, ARGOCD_ENABLED = %s, NIFI_ENABLED = %s)",
    (_name, clusterEnabled, argocdEnabled, enabled, expected) => {
      const { terraform, ...blocks } = synth(clusterEnabled, argocdEnabled, enabled);
      expect(blocks).toEqual(expected);
    },
  );

  it("refuses NiFi without a cluster, and names both toggles", () => {
    expect(() => create(false, false, true)).toThrow(/NIFI_ENABLED.*EKS_ENABLED/);
  });

  // Argo CD deploys NiFi. Without it, the Application would never be synced, or never be deleted.
  it("refuses NiFi without Argo CD, and names both toggles", () => {
    expect(() => create(true, false, true)).toThrow(
      "NIFI_ENABLED needs ARGOCD_ENABLED: nifi can't run without Argo CD.",
    );
  });

  it("keeps the same state in every step, or there would be nothing to destroy", () => {
    const { backend } = synth(true, true, true).terraform;
    expect(backend.s3.key).toBe("nifi/terraform.tfstate");
    expect(synth(true, true, false).terraform.backend).toEqual(backend);
    expect(synth(true, false, false).terraform.backend).toEqual(backend);
    expect(synth(false, false, false).terraform.backend).toEqual(backend);
  });

  // Compared with "on" itself, so a provider added only there fails: its resources need it to go.
  it("keeps the providers when NiFi is switched off, or Terraform couldn't delete it", () => {
    const on = synth(true, true, true);
    for (const off of [synth(true, true, false), synth(true, false, false)]) {
      expect(off.provider).toEqual(on.provider);
      expect(off.terraform).toEqual(on.terraform);
    }
  });

  // cdktn deploys in this order, also when it destroys. Only Argo CD can delete what it deployed, so
  // it has to be there before NiFi, and may only go after it. These are all allowed combinations.
  it.each([
    ["the cluster, Argo CD, NiFi", true, true, true],
    ["the cluster, Argo CD, then NiFi, which goes while Argo CD stays", true, true, false],
    ["the cluster, NiFi, then Argo CD, so both can go in one PR", true, false, false],
    ["NiFi, Argo CD, then the cluster, so it stays if they can't be deleted", false, false, false],
  ])(
    "deploys %s (EKS_ENABLED = %s, ARGOCD_ENABLED = %s, NIFI_ENABLED = %s)",
    (_name, clusterEnabled, argocdEnabled, enabled) => {
      const { eks, argocd, nifi } = create(clusterEnabled, argocdEnabled, enabled);
      const dependencies = (stack: { dependencies: object[] }) => stack.dependencies.map(String);
      const cluster = clusterEnabled ? ["eks"] : [];
      expect(dependencies(eks)).toEqual(clusterEnabled ? [] : ["argocd", "nifi"]);
      expect(dependencies(argocd)).toEqual(argocdEnabled ? cluster : [...cluster, "nifi"]);
      expect(dependencies(nifi)).toEqual(argocdEnabled ? [...cluster, "argocd"] : cluster);
    },
  );

  describe("links", () => {
    const { resource, module } = synth(true, true, true);
    const objects = resource.kubernetes_manifest;
    const ingress = objects.ingress.manifest;
    const find = (kind: string) => deployed.find((object) => object.kind === kind);
    const statefulSet = find("StatefulSet");
    const pod = statefulSet.spec.template.spec;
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
      expect(namespace).toBe(statefulSet.metadata.namespace);
      expect(service_account).toBe(pod.serviceAccountName);
    });

    // They would undo each other's changes, or delete it for the other.
    it("deploys no object that Argo CD deploys too", () => {
      const title = ({ kind, metadata }: { kind: string; metadata: { name: string } }) =>
        `${kind} ${metadata.name}`;
      const manifests = Object.values<{ manifest: Parameters<typeof title>[0] }>(objects);
      const own = manifests.map(({ manifest }) => title(manifest));
      expect(own.filter((name) => deployed.map(title).includes(name))).toEqual([]);
    });

    it("sends Argo CD to the cluster that is registered in it", () => {
      const { argocd } = create(true, true, true);
      const secret = JSON.parse(Testing.synth(argocd, true)).resource.kubernetes_secret_v1;
      const { metadata, data } = secret["in-cluster"];
      const application = objects.application.manifest;
      expect(application.metadata.namespace).toBe(metadata.namespace);
      expect(application.spec.destination.name).toBe(data.name);
      expect(application.spec.project).toBe(data.project); // Only this project may use it.
      for (const { metadata } of deployed) {
        expect(metadata.namespace).toBe(application.spec.destination.namespace);
      }
    });

    it("leads from Terraform's Ingress to Argo CD's Service", () => {
      const { name, port } = ingress.spec.rules[0].http.paths[0].backend.service;
      const service = deployed.find(
        ({ kind, metadata }) => kind === "Service" && metadata.name === name,
      );
      expect(service.spec.ports.map(({ port }: { port: number }) => port)).toEqual([port.number]);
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

  // This repo is public, so its files and the plan in the PR comment are too. The state is not the place either.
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
      expect(leaks(synth(true, true, true))).toEqual([]);
      expect(leaks({ deployed })).toEqual([]);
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

import { App } from "cdk8s";
import { NifiArgocdChart, NifiTerraformChart } from "../stack/k8s/nifi-chart";

const HOST = "nifi.example.com";
const REGION = "eu-west-1"; // Not the real one, so a region in the code itself fails.
const CERTIFICATE_ARN = "arn:aws:acm:eu-west-1:123456789012:certificate/example";
const NODE_CERTIFICATE = "-----BEGIN CERTIFICATE-----\nexample\n-----END CERTIFICATE-----\n";

describe("the NiFi charts", () => {
  const argocd = new NifiArgocdChart(new App(), "nifi", { host: HOST, region: REGION });
  const terraform = new NifiTerraformChart(new App(), "nifi", {
    host: HOST,
    certificateArn: CERTIFICATE_ARN,
    nodeCertificate: NODE_CERTIFICATE,
  });
  const objects = [...argocd.toJson(), ...terraform.toJson()];
  const title = ({ kind, metadata }: { kind: string; metadata: { name: string } }) =>
    `${kind} ${metadata.name}`;

  const metadata = { name: "nifi", namespace: "nifi" };
  const address = "$(POD_NAME).nifi-nodes.nifi.svc.cluster.local";
  const expected: Record<string, object> = {
    "StorageClass nifi": {
      apiVersion: "storage.k8s.io/v1",
      kind: "StorageClass",
      metadata: { name: "nifi" },
      provisioner: "ebs.csi.eks.amazonaws.com",
      volumeBindingMode: "WaitForFirstConsumer",
      reclaimPolicy: "Delete",
      allowVolumeExpansion: true,
      parameters: { type: "gp3", encrypted: "true" },
    },
    "Namespace nifi": { apiVersion: "v1", kind: "Namespace", metadata: { name: "nifi" } },
    "ServiceAccount nifi": { apiVersion: "v1", kind: "ServiceAccount", metadata },
    // What NiFi needs to elect a leader and to keep its cluster state. It renews its lease with
    // patch, so without that the cluster never forms.
    "Role nifi": {
      apiVersion: "rbac.authorization.k8s.io/v1",
      kind: "Role",
      metadata,
      rules: [
        {
          apiGroups: ["coordination.k8s.io"],
          resources: ["leases"],
          verbs: ["create", "get", "patch", "update"],
        },
        {
          apiGroups: [""],
          resources: ["configmaps"],
          verbs: ["create", "delete", "get", "list", "patch", "update"],
        },
      ],
    },
    "RoleBinding nifi": {
      apiVersion: "rbac.authorization.k8s.io/v1",
      kind: "RoleBinding",
      metadata,
      roleRef: { apiGroup: "rbac.authorization.k8s.io", kind: "Role", name: "nifi" },
      subjects: [{ kind: "ServiceAccount", name: "nifi", namespace: "nifi" }],
    },
    "ConfigMap nifi": {
      apiVersion: "v1",
      kind: "ConfigMap",
      metadata,
      data: { "node.crt": NODE_CERTIFICATE },
    },
    // Without clusterIP None the pods get no names of their own. Without
    // publishNotReadyAddresses they can't find each other, so none ever gets ready.
    "Service nifi-nodes": {
      apiVersion: "v1",
      kind: "Service",
      metadata: { name: "nifi-nodes", namespace: "nifi" },
      spec: {
        clusterIP: "None",
        publishNotReadyAddresses: true,
        selector: { app: "nifi" },
        ports: [{ name: "cluster", port: 11443 }],
      },
    },
    "StatefulSet nifi": {
      apiVersion: "apps/v1",
      kind: "StatefulSet",
      metadata,
      spec: {
        replicas: 3,
        podManagementPolicy: "Parallel",
        updateStrategy: { type: "RollingUpdate", rollingUpdate: { maxUnavailable: 3 } },
        serviceName: "nifi-nodes",
        selector: { matchLabels: { app: "nifi" } },
        template: {
          metadata: { labels: { app: "nifi" } },
          spec: {
            serviceAccountName: "nifi",
            enableServiceLinks: false,
            terminationGracePeriodSeconds: 60,
            securityContext: { runAsUser: 1000, runAsGroup: 1000, fsGroup: 1000 },
            nodeSelector: { "topology.kubernetes.io/zone": "eu-west-1a" },
            volumes: [
              { name: "secrets", emptyDir: { medium: "Memory" } },
              { name: "config", configMap: { name: "nifi" } },
            ],
            initContainers: [
              {
                name: "secrets",
                image: "public.ecr.aws/aws-cli/aws-cli:2.44.8",
                command: ["/bin/sh", "-ec", expect.any(String)], // Run in nifi-start-test.ts.
                env: [{ name: "AWS_REGION", value: REGION }],
                volumeMounts: [{ name: "secrets", mountPath: "/secrets" }],
              },
            ],
            containers: [
              {
                name: "nifi",
                image: "apache/nifi:2.7.2",
                command: ["/bin/sh", "-ec", expect.any(String)], // Run in nifi-start-test.ts.
                env: [
                  { name: "POD_NAME", valueFrom: { fieldRef: { fieldPath: "metadata.name" } } },
                  { name: "NIFI_WEB_HTTPS_HOST", value: address },
                  { name: "NIFI_CLUSTER_ADDRESS", value: address },
                  { name: "NIFI_REMOTE_INPUT_HOST", value: address },
                  { name: "NIFI_WEB_PROXY_HOST", value: "nifi.example.com:443" },
                  { name: "NIFI_CLUSTER_IS_NODE", value: "true" },
                  { name: "NIFI_CLUSTER_NODE_PROTOCOL_PORT", value: "11443" },
                  { name: "NIFI_ELECTION_MAX_CANDIDATES", value: "3" },
                  {
                    name: "NIFI_CLUSTER_LEADER_ELECTION_IMPLEMENTATION",
                    value: "KubernetesLeaderElectionManager",
                  },
                  { name: "NIFI_STATE_MANAGEMENT_PROVIDER_CLUSTER", value: "kubernetes-provider" },
                  { name: "SINGLE_USER_CREDENTIALS_USERNAME", value: "admin" },
                ],
                ports: [
                  { name: "https", containerPort: 8443 },
                  { name: "health", containerPort: 52020 },
                ],
                volumeMounts: [
                  { name: "data", mountPath: "/data" },
                  { name: "config", mountPath: "/config" },
                  { name: "secrets", mountPath: "/secrets" },
                ],
                startupProbe: {
                  httpGet: { path: "/health", port: "health" },
                  periodSeconds: 10,
                  timeoutSeconds: 5,
                  failureThreshold: 90,
                },
                readinessProbe: {
                  exec: { command: ["/bin/sh", "-c", expect.any(String)] }, // This one too.
                  periodSeconds: 10,
                  timeoutSeconds: 10,
                  failureThreshold: 3,
                },
                livenessProbe: {
                  httpGet: { path: "/health", port: "health" },
                  periodSeconds: 30,
                  timeoutSeconds: 10,
                  failureThreshold: 6,
                },
                resources: {
                  requests: { cpu: "500m", memory: "2Gi", "ephemeral-storage": "2Gi" },
                  limits: { memory: "3Gi", "ephemeral-storage": "16Gi" },
                },
              },
            ],
          },
        },
        volumeClaimTemplates: [
          {
            metadata: { name: "data" },
            spec: {
              accessModes: ["ReadWriteOnce"],
              storageClassName: "nifi",
              resources: { requests: { storage: "10Gi" } },
            },
          },
        ],
      },
    },
    "PodDisruptionBudget nifi": {
      apiVersion: "policy/v1",
      kind: "PodDisruptionBudget",
      metadata,
      spec: { maxUnavailable: 1, selector: { matchLabels: { app: "nifi" } } },
    },
    "Service nifi": {
      apiVersion: "v1",
      kind: "Service",
      metadata,
      spec: {
        type: "ClusterIP",
        selector: { app: "nifi" },
        ports: [{ port: 8443, targetPort: "https" }],
      },
    },
    "IngressClass nifi": {
      apiVersion: "networking.k8s.io/v1",
      kind: "IngressClass",
      metadata: { name: "nifi" },
      spec: { controller: "eks.amazonaws.com/alb" },
    },
    // A login only works on the node that issued it, so without stickiness users get logged out.
    "Ingress nifi": {
      apiVersion: "networking.k8s.io/v1",
      kind: "Ingress",
      metadata: {
        ...metadata,
        annotations: {
          "alb.ingress.kubernetes.io/scheme": "internet-facing",
          "alb.ingress.kubernetes.io/target-type": "ip",
          "alb.ingress.kubernetes.io/listen-ports": '[{"HTTP": 80}, {"HTTPS": 443}]',
          "alb.ingress.kubernetes.io/ssl-redirect": "443",
          "alb.ingress.kubernetes.io/ssl-policy": "ELBSecurityPolicy-TLS13-1-2-Res-PQ-2025-09",
          "alb.ingress.kubernetes.io/certificate-arn": CERTIFICATE_ARN,
          "alb.ingress.kubernetes.io/backend-protocol": "HTTPS",
          "alb.ingress.kubernetes.io/healthcheck-protocol": "HTTP",
          "alb.ingress.kubernetes.io/healthcheck-port": "52020",
          "alb.ingress.kubernetes.io/healthcheck-path": "/health/cluster",
          "alb.ingress.kubernetes.io/target-group-attributes":
            "stickiness.enabled=true,stickiness.lb_cookie.duration_seconds=86400",
          "alb.ingress.kubernetes.io/load-balancer-attributes": "idle_timeout.timeout_seconds=60",
        },
      },
      spec: {
        ingressClassName: "nifi",
        rules: [
          {
            host: HOST,
            http: {
              paths: [
                {
                  path: "/",
                  pathType: "Prefix",
                  backend: { service: { name: "nifi", port: { number: 8443 } } },
                },
              ],
            },
          },
        ],
      },
    },
  };

  // If both had the same object, they would undo each other's changes, or delete it for the other.
  // Argo CD must not get the namespace: the volumes go with it.
  it("gives each object to either Argo CD or Terraform", () => {
    expect(argocd.toJson().map(title)).toEqual([
      "ServiceAccount nifi",
      "Role nifi",
      "RoleBinding nifi",
      "Service nifi-nodes",
      "StatefulSet nifi",
      "PodDisruptionBudget nifi",
      "Service nifi",
    ]);
    expect(terraform.toJson().map(title)).toEqual([
      "StorageClass nifi",
      "Namespace nifi",
      "ConfigMap nifi",
      "IngressClass nifi",
      "Ingress nifi",
    ]);
    expect(objects.map(title).sort()).toEqual(Object.keys(expected).sort());
  });

  // toEqual on everything, so an extra setting fails too: it could cost money.
  it.each(Object.entries(expected))("%s", (name, object) => {
    expect(objects.find((candidate) => title(candidate) === name)).toEqual(object);
  });

  // Terraform would replace ${...} and %{...} in every string, also in a shell script.
  it("leaves no text for Terraform to replace", () => {
    expect(JSON.stringify(objects)).not.toMatch(/[$%]\{/);
  });

  describe("links", () => {
    const storageClass = terraform.storageClass.toJson();
    const namespace = terraform.namespaceObject.toJson();
    const serviceAccount = argocd.serviceAccount.toJson();
    const role = argocd.role.toJson();
    const roleBinding = argocd.roleBinding.toJson();
    const config = terraform.config.toJson();
    const nodes = argocd.nodes.toJson();
    const statefulSet = argocd.statefulSet.toJson();
    const disruptionBudget = argocd.disruptionBudget.toJson();
    const service = argocd.service.toJson();
    const ingressClass = terraform.ingressClass.toJson();
    const ingress = terraform.ingress.toJson();

    const pod = statefulSet.spec.template.spec;
    const [init] = pod.initContainers;
    const [container] = pod.containers;
    const portNamed = (name: string) =>
      container.ports.find((port: { name: string }) => port.name === name).containerPort;
    const env = (name: string) =>
      container.env.find((variable: { name: string }) => variable.name === name).value;
    const annotation = (name: string) =>
      ingress.metadata.annotations[`alb.ingress.kubernetes.io/${name}`];

    it("puts everything in the namespace that Terraform creates", () => {
      for (const { metadata } of [
        serviceAccount,
        role,
        roleBinding,
        config,
        nodes,
        statefulSet,
        disruptionBudget,
        service,
        ingress,
      ]) {
        expect(metadata.namespace).toBe(namespace.metadata.name);
      }
    });

    it("gives no namespace to the objects that can't have one", () => {
      for (const { metadata } of [storageClass, namespace, ingressClass]) {
        expect(metadata).not.toHaveProperty("namespace");
      }
    });

    it("selects the pods", () => {
      const { labels } = statefulSet.spec.template.metadata;
      for (const selector of [
        statefulSet.spec.selector.matchLabels,
        disruptionBudget.spec.selector.matchLabels,
        nodes.spec.selector,
        service.spec.selector,
      ]) {
        expect(selector).not.toEqual({});
        expect(labels).toMatchObject(selector);
      }
    });

    it("lets the pods, and nobody else, use the role", () => {
      expect(roleBinding.roleRef.name).toBe(role.metadata.name);
      const { name, namespace } = serviceAccount.metadata;
      expect(roleBinding.subjects).toEqual([{ kind: "ServiceAccount", name, namespace }]);
      expect(pod.serviceAccountName).toBe(name);
    });

    it("leads from the Ingress through the Service to NiFi's HTTPS port", () => {
      const backend = ingress.spec.rules[0].http.paths[0].backend.service;
      expect(backend.name).toBe(service.metadata.name);
      const port = service.spec.ports.find(
        ({ port }: { port: number }) => port === backend.port.number,
      );
      expect(portNamed(port.targetPort)).toBe(8443);
      expect(annotation("backend-protocol")).toBe("HTTPS");
    });

    // NiFi answers these on another port than the site, without HTTPS and without a login.
    it("asks for NiFi's health where it answers", () => {
      const port = portNamed("health");
      expect(container.command[2]).toContain(`http://0.0.0.0:${port}`);
      for (const { httpGet } of [container.startupProbe, container.livenessProbe]) {
        expect(portNamed(httpGet.port)).toBe(port);
      }
      expect(annotation("healthcheck-port")).toBe(`${port}`);
      expect(container.readinessProbe.exec.command[2]).toContain(
        `http://localhost:${port}${annotation("healthcheck-path")} `,
      );
    });

    it("gives every node the name that the others find it under", () => {
      expect(statefulSet.spec.serviceName).toBe(nodes.metadata.name);
      const domain = `${nodes.metadata.name}.${nodes.metadata.namespace}.svc.cluster.local`;
      const names = ["NIFI_WEB_HTTPS_HOST", "NIFI_CLUSTER_ADDRESS", "NIFI_REMOTE_INPUT_HOST"];
      for (const name of names) expect(env(name)).toBe(`$(POD_NAME).${domain}`);
      // Kubernetes only fills in variables that come earlier in the list.
      expect(container.env[0].name).toBe("POD_NAME");
      expect(env("NIFI_CLUSTER_NODE_PROTOCOL_PORT")).toBe(`${nodes.spec.ports[0].port}`);
    });

    // NiFi doesn't support different versions in one cluster.
    it("replaces all nodes at once", () => {
      const { replicas, updateStrategy } = statefulSet.spec;
      expect(updateStrategy.rollingUpdate.maxUnavailable).toBe(replicas);
    });

    it("waits for all nodes before it chooses a flow", () => {
      expect(env("NIFI_ELECTION_MAX_CANDIDATES")).toBe(`${statefulSet.spec.replicas}`);
    });

    // Some processors only run on the primary node. Before every try, the other nodes ask
    // Kubernetes which one that is, and EKS logs each request. NiFi's default is a try every 10 ms.
    it("lets idle processors wait a second, or the cluster's logs get expensive", () => {
      expect(container.command[2]).toContain("prop_replace 'nifi.bored.yield.duration' '1 sec'\n");
    });

    it("mounts every volume, and has a volume for every mount", () => {
      const names = (list: { name: string }[]) => list.map(({ name }) => name).sort();
      const claims = statefulSet.spec.volumeClaimTemplates.map(
        ({ metadata }: { metadata: { name: string } }) => metadata,
      );
      expect(names(container.volumeMounts)).toEqual(names([...pod.volumes, ...claims]));
      expect(container.volumeMounts).toEqual(expect.arrayContaining(init.volumeMounts));
    });

    it("gives the pods the ConfigMap with the node certificate", () => {
      const volume = pod.volumes.find(({ name }: { name: string }) => name === "config");
      expect(volume.configMap.name).toBe(config.metadata.name);
      for (const file of Object.keys(config.data)) {
        expect(container.command[2]).toContain(`'/config/${file}'`);
      }
    });

    it("stores the data on volumes of its own StorageClass", () => {
      const [claim] = statefulSet.spec.volumeClaimTemplates;
      expect(claim.spec.storageClassName).toBe(storageClass.metadata.name);
    });

    // The one named alb belongs to nginx: both stacks would create and delete the same object.
    it("uses an IngressClass of its own for the built-in controller", () => {
      expect(ingress.spec.ingressClassName).toBe(ingressClass.metadata.name);
      expect(ingressClass.metadata.name).not.toBe("alb");
      expect(ingressClass.spec.controller).toBe("eks.amazonaws.com/alb");
    });
  });
});

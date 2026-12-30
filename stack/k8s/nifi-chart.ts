import { Chart } from "cdk8s";
import { k8s } from "cdk8s-plus-37";
import { Construct } from "constructs";

const NAME = "nifi";
const METADATA = { name: NAME, namespace: NAME };
const LABELS = { app: NAME };
export const SERVICE_ACCOUNT = NAME;
const REPLICAS = 3;
const HTTPS_PORT = 8443;
const CLUSTER_PORT = 11443;
const HEALTH_PORT = 52020;
const NODES = `${NAME}-nodes`;
export const NODE_DOMAIN = `${NODES}.${NAME}.svc.cluster.local`;
const ADDRESS = `$(POD_NAME).${NODE_DOMAIN}`;

const FETCH_SECRETS = ["admin-password", "sensitive-props-key", "node-key"]
  .map(
    (secret) =>
      `aws secretsmanager get-secret-value --secret-id ${NAME}/${secret}` +
      ` --query SecretString --output text > /secrets/${secret}`,
  )
  .join("\n");

const PROPERTIES: Record<string, string> = {
  "nifi.flow.configuration.file": "/data/flow/flow.json.gz",
  "nifi.flow.configuration.archive.dir": "/data/flow/archive",
  "nifi.database.directory": "/data/database_repository",
  "nifi.flowfile.repository.directory": "/data/flowfile_repository",
  "nifi.content.repository.directory.default": "/data/content_repository",
  "nifi.content.repository.archive.max.usage.percentage": "50%",
  "nifi.provenance.repository.directory.default": "/data/provenance_repository",
  "nifi.provenance.repository.max.storage.size": "1 GB",
  "nifi.nar.persistence.provider.properties.directory": "/data/nar_repository",
  "nifi.asset.manager.properties.directory": "/data/assets",
  "nifi.security.keystore": "",
  "nifi.security.keystoreType": "PEM",
  "nifi.security.keystore.certificate": "/config/node.crt",
  "nifi.security.keystore.privateKey": "/secrets/node-key",
  "nifi.security.truststore": "",
  "nifi.security.truststoreType": "PEM",
  "nifi.security.truststore.certificate": "/config/node.crt",
  "nifi.cluster.node.connection.timeout": "15 secs",
  "nifi.cluster.node.read.timeout": "15 secs",
  "nifi.bored.yield.duration": "1 sec",
};

const START = [
  '. "$NIFI_BASE_DIR/scripts/common.sh"',
  ...Object.entries(PROPERTIES).map(([name, value]) => `prop_replace '${name}' '${value}'`),
  `sed -i 's|\\./state/local|/data/state/local|' "$NIFI_HOME/conf/state-management.xml"`,
  `echo 'management.server.address=http://0.0.0.0:${HEALTH_PORT}' >> "$nifi_bootstrap_file"`,
  "NIFI_SENSITIVE_PROPS_KEY=$(cat /secrets/sensitive-props-key)",
  "SINGLE_USER_CREDENTIALS_PASSWORD=$(cat /secrets/admin-password)",
  "export NIFI_SENSITIVE_PROPS_KEY SINGLE_USER_CREDENTIALS_PASSWORD",
  'exec "$NIFI_BASE_DIR/scripts/start.sh"',
].join("\n");

const IS_CONNECTED =
  `curl -fsS http://localhost:${HEALTH_PORT}/health/cluster` + " | grep -q 'Status: CONNECTED'";

interface NifiArgocdChartProps {
  host: string;
  region: string;
}

/** What Argo CD deploys. This becomes text in Git, so it can't use a value from Terraform. */
export class NifiArgocdChart extends Chart {
  readonly serviceAccount: k8s.KubeServiceAccount;
  readonly role: k8s.KubeRole;
  readonly roleBinding: k8s.KubeRoleBinding;
  readonly nodes: k8s.KubeService;
  readonly statefulSet: k8s.KubeStatefulSet;
  readonly disruptionBudget: k8s.KubePodDisruptionBudget;
  readonly service: k8s.KubeService;

  constructor(scope: Construct, id: string, { host, region }: NifiArgocdChartProps) {
    super(scope, id);

    this.serviceAccount = new k8s.KubeServiceAccount(this, "service-account", {
      metadata: { ...METADATA, name: SERVICE_ACCOUNT },
    });

    this.role = new k8s.KubeRole(this, "role", {
      metadata: METADATA,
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
    });

    this.roleBinding = new k8s.KubeRoleBinding(this, "role-binding", {
      metadata: METADATA,
      roleRef: { apiGroup: "rbac.authorization.k8s.io", kind: "Role", name: this.role.name },
      subjects: [{ kind: "ServiceAccount", name: this.serviceAccount.name, namespace: NAME }],
    });

    this.nodes = new k8s.KubeService(this, "nodes", {
      metadata: { ...METADATA, name: NODES },
      spec: {
        clusterIp: "None",
        publishNotReadyAddresses: true,
        selector: LABELS,
        ports: [{ name: "cluster", port: CLUSTER_PORT }],
      },
    });

    this.statefulSet = new k8s.KubeStatefulSet(this, "stateful-set", {
      metadata: METADATA,
      spec: {
        replicas: REPLICAS,
        podManagementPolicy: "Parallel",
        // All nodes at once: NiFi doesn't support different versions in one cluster.
        updateStrategy: {
          type: "RollingUpdate",
          rollingUpdate: { maxUnavailable: k8s.IntOrString.fromNumber(REPLICAS) },
        },
        serviceName: this.nodes.name,
        selector: { matchLabels: LABELS },
        template: {
          metadata: { labels: LABELS },
          spec: {
            serviceAccountName: this.serviceAccount.name,
            enableServiceLinks: false,
            terminationGracePeriodSeconds: 60,
            securityContext: { runAsUser: 1000, runAsGroup: 1000, fsGroup: 1000 },
            nodeSelector: { "topology.kubernetes.io/zone": `${region}a` },
            volumes: [
              { name: "secrets", emptyDir: { medium: "Memory" } },
              { name: "config", configMap: { name: NAME } },
            ],
            initContainers: [
              {
                name: "secrets",
                image: "public.ecr.aws/aws-cli/aws-cli:2.44.8",
                command: ["/bin/sh", "-ec", FETCH_SECRETS],
                env: [{ name: "AWS_REGION", value: region }],
                volumeMounts: [{ name: "secrets", mountPath: "/secrets" }],
              },
            ],
            containers: [
              {
                name: NAME,
                image: "apache/nifi:2.7.2",
                command: ["/bin/sh", "-ec", START],
                env: [
                  { name: "POD_NAME", valueFrom: { fieldRef: { fieldPath: "metadata.name" } } },
                  { name: "NIFI_WEB_HTTPS_HOST", value: ADDRESS },
                  { name: "NIFI_CLUSTER_ADDRESS", value: ADDRESS },
                  { name: "NIFI_REMOTE_INPUT_HOST", value: ADDRESS },
                  { name: "NIFI_WEB_PROXY_HOST", value: `${host}:443` },
                  { name: "NIFI_CLUSTER_IS_NODE", value: "true" },
                  { name: "NIFI_CLUSTER_NODE_PROTOCOL_PORT", value: `${CLUSTER_PORT}` },
                  { name: "NIFI_ELECTION_MAX_CANDIDATES", value: `${REPLICAS}` },
                  {
                    name: "NIFI_CLUSTER_LEADER_ELECTION_IMPLEMENTATION",
                    value: "KubernetesLeaderElectionManager",
                  },
                  { name: "NIFI_STATE_MANAGEMENT_PROVIDER_CLUSTER", value: "kubernetes-provider" },
                  { name: "SINGLE_USER_CREDENTIALS_USERNAME", value: "admin" },
                ],
                ports: [
                  { name: "https", containerPort: HTTPS_PORT },
                  { name: "health", containerPort: HEALTH_PORT },
                ],
                volumeMounts: [
                  { name: "data", mountPath: "/data" },
                  { name: "config", mountPath: "/config" },
                  { name: "secrets", mountPath: "/secrets" },
                ],
                startupProbe: {
                  httpGet: { path: "/health", port: k8s.IntOrString.fromString("health") },
                  periodSeconds: 10,
                  timeoutSeconds: 5,
                  failureThreshold: 90,
                },
                readinessProbe: {
                  exec: { command: ["/bin/sh", "-c", IS_CONNECTED] },
                  periodSeconds: 10,
                  timeoutSeconds: 10,
                  failureThreshold: 3,
                },
                livenessProbe: {
                  httpGet: { path: "/health", port: k8s.IntOrString.fromString("health") },
                  periodSeconds: 30,
                  timeoutSeconds: 10,
                  failureThreshold: 6,
                },
                resources: {
                  requests: {
                    cpu: k8s.Quantity.fromString("500m"),
                    memory: k8s.Quantity.fromString("2Gi"),
                    "ephemeral-storage": k8s.Quantity.fromString("2Gi"),
                  },
                  limits: {
                    memory: k8s.Quantity.fromString("3Gi"),
                    "ephemeral-storage": k8s.Quantity.fromString("16Gi"),
                  },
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
              storageClassName: NAME,
              resources: { requests: { storage: k8s.Quantity.fromString("10Gi") } },
            },
          },
        ],
      },
    });

    this.disruptionBudget = new k8s.KubePodDisruptionBudget(this, "disruption-budget", {
      metadata: METADATA,
      spec: {
        maxUnavailable: k8s.IntOrString.fromNumber(1),
        selector: { matchLabels: LABELS },
      },
    });

    this.service = new k8s.KubeService(this, "service", {
      metadata: METADATA,
      spec: {
        type: "ClusterIP",
        selector: LABELS,
        ports: [{ port: HTTPS_PORT, targetPort: k8s.IntOrString.fromString("https") }],
      },
    });
  }
}

interface NifiTerraformChartProps {
  host: string;
  certificateArn: string;
  nodeCertificate: string;
}

/** What Terraform deploys: objects that need its values, and those that must outlive a sync. */
export class NifiTerraformChart extends Chart {
  readonly storageClass: k8s.KubeStorageClass;
  readonly namespaceObject: k8s.KubeNamespace;
  readonly config: k8s.KubeConfigMap;
  readonly ingressClass: k8s.KubeIngressClass;
  readonly ingress: k8s.KubeIngress;

  constructor(
    scope: Construct,
    id: string,
    { host, certificateArn, nodeCertificate }: NifiTerraformChartProps,
  ) {
    super(scope, id);

    this.storageClass = new k8s.KubeStorageClass(this, "storage-class", {
      metadata: { name: NAME },
      provisioner: "ebs.csi.eks.amazonaws.com",
      volumeBindingMode: "WaitForFirstConsumer",
      reclaimPolicy: "Delete",
      allowVolumeExpansion: true,
      parameters: { type: "gp3", encrypted: "true" },
    });

    this.namespaceObject = new k8s.KubeNamespace(this, "namespace", { metadata: { name: NAME } });
    this.config = new k8s.KubeConfigMap(this, "config", {
      metadata: METADATA,
      data: { "node.crt": nodeCertificate },
    });

    this.ingressClass = new k8s.KubeIngressClass(this, "ingress-class", {
      metadata: { name: NAME },
      spec: { controller: "eks.amazonaws.com/alb" },
    });

    this.ingress = new k8s.KubeIngress(this, "ingress", {
      metadata: {
        ...METADATA,
        annotations: {
          "alb.ingress.kubernetes.io/scheme": "internet-facing",
          "alb.ingress.kubernetes.io/target-type": "ip",
          "alb.ingress.kubernetes.io/listen-ports": '[{"HTTP": 80}, {"HTTPS": 443}]',
          "alb.ingress.kubernetes.io/ssl-redirect": "443",
          "alb.ingress.kubernetes.io/ssl-policy": "ELBSecurityPolicy-TLS13-1-2-Res-PQ-2025-09",
          "alb.ingress.kubernetes.io/certificate-arn": certificateArn,
          "alb.ingress.kubernetes.io/backend-protocol": "HTTPS",
          "alb.ingress.kubernetes.io/healthcheck-protocol": "HTTP",
          "alb.ingress.kubernetes.io/healthcheck-port": `${HEALTH_PORT}`,
          "alb.ingress.kubernetes.io/healthcheck-path": "/health/cluster",
          "alb.ingress.kubernetes.io/target-group-attributes":
            "stickiness.enabled=true,stickiness.lb_cookie.duration_seconds=86400",
          "alb.ingress.kubernetes.io/load-balancer-attributes": "idle_timeout.timeout_seconds=60",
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
                  backend: { service: { name: NAME, port: { number: HTTPS_PORT } } },
                },
              ],
            },
          },
        ],
      },
    });
  }
}

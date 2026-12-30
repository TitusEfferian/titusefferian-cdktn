/* eslint-disable sonarjs/constructor-for-side-effects -- constructs register themselves in their scope */
import { App as K8sApp } from "cdk8s";
import { Construct } from "constructs";
import { EksPodIdentityAssociation } from "../../.gen/providers/aws/eks-pod-identity-association";
import { Manifest } from "../../.gen/providers/kubernetes/manifest";
import { TimeProvider } from "../../.gen/providers/time/provider";
import { Sleep } from "../../.gen/providers/time/sleep";
import { EphemeralTlsPrivateKey } from "../../.gen/providers/tls/ephemeral-tls-private-key";
import { TlsProvider } from "../../.gen/providers/tls/provider";
import { SelfSignedCert } from "../../.gen/providers/tls/self-signed-cert";
import { IamRole } from "../../.gen/modules/iam-role";
import { SecretsManager } from "../../.gen/modules/secrets-manager";
import { AwsStack } from "../aws/aws-stack";
import { CLUSTER_NAME } from "../aws/eks-stack";
import {
  ARGOCD_DESTINATION,
  ARGOCD_NAMESPACE,
  ARGOCD_PROJECT,
  type ArgocdStack,
} from "./argocd-stack";
import { NifiTerraformChart, NODE_DOMAIN, SERVICE_ACCOUNT } from "./nifi-chart";
import { FOLDER, HOST } from "./nifi-manifests";
import {
  aliasRecord,
  connectToCluster,
  validatedCertificate,
  type WorkloadOptions,
} from "./workload";

const KEY_VERSION = 1;

interface NifiOptions extends WorkloadOptions {
  argocd: ArgocdStack;
  argocdEnabled: boolean;
}

interface Application {
  apiVersion: "argoproj.io/v1alpha1";
  kind: "Application";
  metadata: { name: string; namespace: string; finalizers: string[] };
  spec: {
    project: string;
    source: { repoURL: string; targetRevision: string; path: string };
    destination: { name: string; namespace: string };
    syncPolicy: { automated: { selfHeal: true } };
  };
}

export class NifiStack extends AwsStack {
  constructor(scope: Construct, id: string, options: NifiOptions) {
    super(scope, id);
    connectToCluster(this, "NIFI_ENABLED", options);
    needArgocd(this, options);
    new TlsProvider(this, "tls");
    new TimeProvider(this, "time");
    if (!options.enabled) return;

    const random = { createRandomPassword: true, randomPasswordOverrideSpecial: "_" };
    const adminPassword = new SecretsManager(this, "admin-password", {
      name: "nifi/admin-password",
      recoveryWindowInDays: 0,
      ...random,
    });
    const sensitivePropsKey = new SecretsManager(this, "sensitive-props-key", {
      name: "nifi/sensitive-props-key",
      recoveryWindowInDays: 0,
      ...random,
    });
    const key = new EphemeralTlsPrivateKey(this, "key", { algorithm: "RSA" });
    const nodeKey = new SecretsManager(this, "node-key", {
      name: "nifi/node-key",
      recoveryWindowInDays: 0,
      secretStringWo: key.privateKeyPemPkcs8,
      secretStringWoVersion: `${KEY_VERSION}`,
    });
    const secrets = [adminPassword, sensitivePropsKey, nodeKey];
    const nodeCertificate = new SelfSignedCert(this, "node-certificate", {
      privateKeyPemWo: key.privateKeyPem,
      privateKeyPemWoVersion: KEY_VERSION,
      subject: [{ commonName: "nifi" }],
      dnsNames: [HOST, `*.${NODE_DOMAIN}`],
      validityPeriodHours: 10 * 365 * 24,
      allowedUses: ["digital_signature", "key_encipherment", "server_auth", "client_auth"],
      dependsOn: [nodeKey],
    });

    const chart = new NifiTerraformChart(new K8sApp(), "nifi", {
      host: HOST,
      certificateArn: validatedCertificate(this, HOST),
      nodeCertificate: nodeCertificate.certPem,
    });

    const role = new IamRole(this, "pod-role", {
      name: "nifi",
      useNamePrefix: false,
      trustPolicyPermissions: {
        PodIdentity: {
          actions: ["sts:AssumeRole", "sts:TagSession"],
          principals: [{ type: "Service", identifiers: ["pods.eks.amazonaws.com"] }],
        },
      },
      createInlinePolicy: true,
      inlinePolicyPermissions: {
        ReadSecrets: {
          actions: ["secretsmanager:GetSecretValue"],
          resources: secrets.map((secret) => secret.secretArnOutput),
        },
      },
    });
    const identity = new EksPodIdentityAssociation(this, "pod-identity", {
      clusterName: CLUSTER_NAME,
      namespace: chart.namespaceObject.name,
      serviceAccount: SERVICE_ACCOUNT,
      roleArn: role.arnOutput,
    });
    const identityReady = new Sleep(this, "pod-identity-ready", {
      createDuration: "30s",
      dependsOn: [identity],
    });

    const storageClass = new Manifest(this, "storage-class", {
      manifest: chart.storageClass.toJson(),
    });
    const namespace = new Manifest(this, "namespace", {
      manifest: chart.namespaceObject.toJson(),
      dependsOn: [storageClass],
    });
    const config = new Manifest(this, "config", {
      manifest: chart.config.toJson(),
      computedFields: ["data"],
      dependsOn: [namespace],
    });
    const application = new Manifest(this, "application", {
      manifest: {
        apiVersion: "argoproj.io/v1alpha1",
        kind: "Application",
        metadata: {
          name: chart.namespaceObject.name,
          namespace: ARGOCD_NAMESPACE,
          // Without it, deleting the Application would leave NiFi running.
          finalizers: ["resources-finalizer.argocd.argoproj.io"],
        },
        spec: {
          project: ARGOCD_PROJECT,
          source: {
            repoURL: "https://github.com/TitusEfferian/titusefferian-cdktn.git",
            targetRevision: "main",
            path: FOLDER,
          },
          destination: { name: ARGOCD_DESTINATION, namespace: chart.namespaceObject.name },
          syncPolicy: { automated: { selfHeal: true } },
        },
      } satisfies Application,
      dependsOn: [identityReady, ...secrets, storageClass, namespace, config],
      // This only says that Argo CD applied the objects. NiFi itself needs minutes more.
      wait: { fields: { "status.operationState.phase": "^Succeeded$" } },
      timeouts: { create: "20m", update: "20m", delete: "20m" },
    });
    const ingressClass = new Manifest(this, "alb-class", {
      manifest: chart.ingressClass.toJson(),
    });
    const ingress = new Manifest(this, "ingress", {
      manifest: chart.ingress.toJson(),
      dependsOn: [namespace, application, ingressClass],
      wait: { fields: { "status.loadBalancer.ingress[0].hostname": ".+" } },
      timeouts: { create: "20m", update: "20m", delete: "20m" },
    });

    aliasRecord(this, HOST, {
      metadata: { name: chart.ingress.name, namespace: chart.namespaceObject.name },
      dependsOn: [ingress],
    });
  }
}

/** Argo CD deploys NiFi, and it's also what deletes it. So it has to be there first and go last. */
function needArgocd(stack: NifiStack, { argocd, argocdEnabled, enabled }: NifiOptions): void {
  if (enabled && !argocdEnabled) {
    throw new Error(
      `NIFI_ENABLED needs ARGOCD_ENABLED: ${stack.node.id} can't run without Argo CD.`,
    );
  }

  if (argocdEnabled) stack.addDependency(argocd);
  else argocd.addDependency(stack);
}

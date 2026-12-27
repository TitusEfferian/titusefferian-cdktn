import { App as K8sApp } from "cdk8s";
import { Construct } from "constructs";
import { EksPodIdentityAssociation } from "@cdktn/provider-aws/lib/eks-pod-identity-association";
import { Manifest } from "@cdktn/provider-kubernetes/lib/manifest";
import { TimeProvider } from "@cdktn/provider-time/lib/provider";
import { Sleep } from "@cdktn/provider-time/lib/sleep";
import { EphemeralTlsPrivateKey } from "@cdktn/provider-tls/lib/ephemeral-tls-private-key";
import { TlsProvider } from "@cdktn/provider-tls/lib/provider";
import { SelfSignedCert } from "@cdktn/provider-tls/lib/self-signed-cert";
import { IamRole } from "../../.gen/modules/iam-role";
import { SecretsManager } from "../../.gen/modules/secrets-manager";
import { AwsStack, REGION } from "../aws/aws-stack";
import { CLUSTER_NAME } from "../aws/eks-stack";
import { NifiChart, NODE_DOMAIN } from "./nifi-chart";
import {
  aliasRecord,
  connectToCluster,
  validatedCertificate,
  type WorkloadOptions,
} from "./workload";

const HOST = "nifi.titusefferian.dev";
const KEY_VERSION = 1;

export class NifiStack extends AwsStack {
  constructor(scope: Construct, id: string, options: WorkloadOptions) {
    super(scope, id);
    connectToCluster(this, "NIFI_ENABLED", options);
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

    const chart = new NifiChart(new K8sApp(), "nifi", {
      host: HOST,
      region: REGION,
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
      serviceAccount: chart.serviceAccount.name,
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
    const serviceAccount = new Manifest(this, "service-account", {
      manifest: chart.serviceAccount.toJson(),
      dependsOn: [namespace],
    });
    new Manifest(this, "permissions", {
      manifest: chart.role.toJson(),
      dependsOn: [namespace],
    });
    const roleBinding = new Manifest(this, "role-binding", {
      manifest: chart.roleBinding.toJson(),
      dependsOn: [namespace],
    });
    const config = new Manifest(this, "config", {
      manifest: chart.config.toJson(),
      computedFields: ["data"],
      dependsOn: [namespace],
    });
    const nodes = new Manifest(this, "nodes", {
      manifest: chart.nodes.toJson(),
      dependsOn: [namespace],
    });
    new Manifest(this, "stateful-set", {
      manifest: chart.statefulSet.toJson(),
      dependsOn: [
        identityReady,
        ...secrets,
        storageClass,
        serviceAccount,
        roleBinding,
        config,
        nodes,
        namespace,
      ],
    });
    new Manifest(this, "disruption-budget", {
      manifest: chart.disruptionBudget.toJson(),
      dependsOn: [namespace],
    });
    const service = new Manifest(this, "web", {
      manifest: chart.service.toJson(),
      dependsOn: [namespace],
    });
    const ingressClass = new Manifest(this, "alb-class", {
      manifest: chart.ingressClass.toJson(),
    });
    const ingress = new Manifest(this, "ingress", {
      manifest: chart.ingress.toJson(),
      dependsOn: [namespace, service, ingressClass],
      wait: { fields: { "status.loadBalancer.ingress[0].hostname": ".+" } },
      timeouts: { create: "20m", update: "20m", delete: "20m" },
    });

    aliasRecord(this, HOST, {
      metadata: { name: chart.ingress.name, namespace: chart.namespaceObject.name },
      dependsOn: [ingress],
    });
  }
}

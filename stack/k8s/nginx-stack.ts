import { App as K8sApp } from "cdk8s";
import { Construct } from "constructs";
import { Manifest } from "../../.gen/providers/kubernetes/manifest";
import { AwsStack } from "../aws/aws-stack";
import { NginxChart } from "./nginx-chart";
import {
  aliasRecord,
  connectToCluster,
  validatedCertificate,
  type WorkloadOptions,
} from "./workload";

const HOST = "nginx.titusefferian.dev";

export class NginxStack extends AwsStack {
  constructor(scope: Construct, id: string, options: WorkloadOptions) {
    super(scope, id);
    connectToCluster(this, "NGINX_ENABLED", options);
    if (!options.enabled) return;

    const chart = new NginxChart(new K8sApp(), "nginx", {
      host: HOST,
      certificateArn: validatedCertificate(this, HOST),
    });

    const namespace = new Manifest(this, "namespace", {
      manifest: chart.namespaceObject.toJson(),
    });
    const deployment = new Manifest(this, "deployment", {
      manifest: chart.deployment.toJson(),
      dependsOn: [namespace],
    });
    const service = new Manifest(this, "service", {
      manifest: chart.service.toJson(),
      dependsOn: [namespace, deployment],
    });
    const ingressClass = new Manifest(this, "ingress-class", {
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

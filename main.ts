/* eslint-disable sonarjs/constructor-for-side-effects -- constructs register themselves in their scope */
import { App } from "cdktn";
import {
  ARGOCD_ENABLED,
  EKS_ENABLED,
  EKS_LOGS_ENABLED,
  NGINX_ENABLED,
  NIFI_ENABLED,
} from "./config/toggles";
import { BackboneStack } from "./stack/aws/backbone-stack";
import { EksStack } from "./stack/aws/eks-stack";
import { LiveAccountStack } from "./stack/aws/live-account-stack";
import { LiveAmplifyStack } from "./stack/aws/live-amplify-stack";
import { LiveDnsStack } from "./stack/aws/live-dns-stack";
import { LiveLegacyLambdasStack } from "./stack/aws/live-legacy-lambdas-stack";
import { LiveSsoStack } from "./stack/aws/live-sso-stack";
import { ArgocdStack } from "./stack/k8s/argocd-stack";
import { NginxStack } from "./stack/k8s/nginx-stack";
import { NifiStack } from "./stack/k8s/nifi-stack";

const app = new App();
new BackboneStack(app, "backbone");
const eks = new EksStack(app, "eks", { enabled: EKS_ENABLED, logs: EKS_LOGS_ENABLED });
new LiveAccountStack(app, "live-account");
new LiveAmplifyStack(app, "live-amplify");
new LiveDnsStack(app, "live-dns");
new LiveLegacyLambdasStack(app, "live-legacy-lambdas");
new LiveSsoStack(app, "live-sso");
const argocd = new ArgocdStack(app, "argocd", {
  eks,
  clusterEnabled: EKS_ENABLED,
  enabled: ARGOCD_ENABLED,
});
new NginxStack(app, "nginx", { eks, clusterEnabled: EKS_ENABLED, enabled: NGINX_ENABLED });
new NifiStack(app, "nifi", {
  eks,
  argocd,
  clusterEnabled: EKS_ENABLED,
  argocdEnabled: ARGOCD_ENABLED,
  enabled: NIFI_ENABLED,
});
app.synth();

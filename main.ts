import { App } from "cdktn";
import { EKS_ENABLED, EKS_LOGS_ENABLED, NGINX_ENABLED } from "./config/toggles";
import { BackboneStack } from "./stack/backbone-stack";
import { EksStack } from "./stack/eks-stack";
import { LiveAccountStack } from "./stack/live-account-stack";
import { LiveAmplifyStack } from "./stack/live-amplify-stack";
import { LiveDnsStack } from "./stack/live-dns-stack";
import { LiveSsoStack } from "./stack/live-sso-stack";
import { NginxStack } from "./stack/nginx-stack";

const app = new App();
new BackboneStack(app, "backbone");
const eks = new EksStack(app, "eks", { enabled: EKS_ENABLED, logs: EKS_LOGS_ENABLED });
new LiveAccountStack(app, "live-account");
new LiveAmplifyStack(app, "live-amplify");
new LiveDnsStack(app, "live-dns");
new LiveSsoStack(app, "live-sso");
new NginxStack(app, "nginx", { eks, clusterEnabled: EKS_ENABLED, enabled: NGINX_ENABLED });
app.synth();

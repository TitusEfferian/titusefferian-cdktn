import { App } from "cdktn";
import { BackboneStack } from "./stack/backbone-stack";
import { LiveAccountStack } from "./stack/live-account-stack";
import { LiveAmplifyStack } from "./stack/live-amplify-stack";
import { LiveDnsStack } from "./stack/live-dns-stack";
import { LiveEksStack } from "./stack/live-eks-stack";
import { LiveSsoStack } from "./stack/live-sso-stack";

// On the next merge, true creates the EKS cluster and its network, and false destroys them.
const EKS_ENABLED = false;

const app = new App();
new BackboneStack(app, "backbone");
new LiveAccountStack(app, "live-account");
new LiveAmplifyStack(app, "live-amplify");
new LiveDnsStack(app, "live-dns");
new LiveEksStack(app, "live-eks", { enabled: EKS_ENABLED });
new LiveSsoStack(app, "live-sso");
app.synth();

import { App } from "cdktn";
import { BackboneStack } from "./stack/backbone-stack";
import { LiveAccountStack } from "./stack/live-account-stack";

const app = new App();
new BackboneStack(app, "backbone");
new LiveAccountStack(app, "live-account");
app.synth();

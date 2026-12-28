import { App } from "cdktn";
import { VercelStack } from "./stack/vercel/vercel-stack";

const app = new App();
new VercelStack(app, "vercel");
app.synth();

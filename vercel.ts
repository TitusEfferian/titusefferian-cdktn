import { App } from "cdktn";
import { VercelStack } from "./stack/vercel/vercel-stack";

// An app of its own, so that neither pipeline can plan or deploy the other one's stacks.
const app = new App();
new VercelStack(app, "vercel");
app.synth();

const mockApp = { synth: jest.fn() };
const mockVercelStack = jest.fn();
// Without TerraformStack, importing any other stack fails.
jest.mock("cdktn", () => ({ App: jest.fn(() => mockApp) }));
jest.mock("../stack/vercel/vercel-stack", () => ({ VercelStack: mockVercelStack }));

describe("vercel.ts", () => {
  it("creates only the Vercel stack", () => {
    jest.isolateModules(() => require("../vercel"));
    expect(mockVercelStack.mock.calls).toEqual([[mockApp, "vercel"]]);
    expect(mockApp.synth).toHaveBeenCalledTimes(1);
  });
});

import { defineConfig, devices } from "@playwright/test";

const port = process.env.E2E_PORT ?? "3000";
const baseURL = `http://localhost:${port}`;

export default defineConfig({
	testDir: "./e2e",
	fullyParallel: true,
	forbidOnly: !!process.env.CI,
	retries: process.env.CI ? 2 : 0,
	workers: process.env.CI ? 1 : undefined,
	reporter: "html",
	use: {
		baseURL,
		trace: "on-first-retry",
	},
	projects: [
		{
			name: "chromium",
			use: { ...devices["Desktop Chrome"] },
		},
	],
	webServer: {
		// E2E_SERVER=start (the nightly run) tests the exported site from `pnpm build`.
		command:
			process.env.E2E_SERVER === "start"
				? `node e2e/static-server.mjs ${port}`
				: `pnpm dev --port ${port}`,
		url: baseURL,
		reuseExistingServer: !process.env.CI,
	},
});

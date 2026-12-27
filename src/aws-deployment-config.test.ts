import { readFile } from "node:fs/promises";
import vm from "node:vm";
import { describe, expect, it } from "vitest";
import { SECURITY_HEADERS } from "../infra/cloudflare/worker.js";

describe("AWS static deployment profile", () => {
	it("keeps the S3 origin private and uses signed CloudFront OAC requests", async () => {
		const config = await readFile("infra/aws/main.tf", "utf8");

		expect(config).toContain('object_ownership = "BucketOwnerEnforced"');
		expect(config).toContain("block_public_acls       = true");
		expect(config).toContain("block_public_policy     = true");
		expect(config).toContain("restrict_public_buckets = true");
		expect(config).toContain('signing_behavior                  = "always"');
		expect(config).toContain('identifiers = ["cloudfront.amazonaws.com"]');
		expect(config).toContain('variable = "AWS:SourceArn"');
		expect(config).not.toContain("aws_lambda");
	});

	it("matches the header policy already live on the Cloudflare Worker", async () => {
		// Until the cutover, infra/cloudflare/worker.js's SECURITY_HEADERS is the
		// policy actually serving production, and infra/aws has not been applied
		// (see docs/setup/deployment.md). Comparing the two keeps the profiles
		// from drifting apart before the cutover.
		const awsConfig = await readFile("infra/aws/main.tf", "utf8");

		expect(awsConfig).toContain(SECURITY_HEADERS["content-security-policy"]);
		expect(awsConfig).toContain(SECURITY_HEADERS["referrer-policy"]);
		expect(awsConfig).toContain(SECURITY_HEADERS["permissions-policy"]);
		expect(awsConfig).toContain(`value    = "${SECURITY_HEADERS["x-dns-prefetch-control"]}"`);
		expect(awsConfig).toContain("content_type_options {");
		expect(awsConfig).toContain(`frame_option = "${SECURITY_HEADERS["x-frame-options"]}"`);
		expect(awsConfig).toContain("access_control_max_age_sec = 63072000");
		expect(awsConfig).toContain("include_subdomains         = true");
		expect(awsConfig).toContain("preload                    = true");
	});

	it("rewrites only exported page routes", async () => {
		const code = await readFile("infra/aws/rewrite.js", "utf8");
		const context: { handler?: (event: { request: unknown }) => { uri: string } } = {};
		vm.runInNewContext(code, context);
		const rewrite = (uri: string) =>
			context.handler?.({
				request: { uri, headers: { host: { value: "akaiserauer.com" } }, querystring: {} },
			}).uri;

		expect(rewrite("/")).toBe("/index.html");
		expect(rewrite("/writing/agent-guardrails")).toBe("/writing/agent-guardrails.html");
		expect(rewrite("/writing/agent-guardrails/")).toBe("/writing/agent-guardrails.html");
		expect(rewrite("/robots.txt")).toBe("/robots.txt");
		expect(rewrite("/_next/static/chunks/app.js")).toBe("/_next/static/chunks/app.js");
		expect(rewrite("/icon")).toBe("/icon");
		expect(rewrite("/opengraph-image")).toBe("/opengraph-image");
	});

	it("redirects every other host to the apex like the Worker did", async () => {
		const code = await readFile("infra/aws/rewrite.js", "utf8");
		const context: {
			handler?: (event: { request: unknown }) => {
				statusCode?: number;
				uri?: string;
				headers?: { location: { value: string } };
			};
		} = {};
		vm.runInNewContext(code, context);
		const run = (host: string, uri: string, querystring = {}) =>
			context.handler?.({ request: { uri, headers: { host: { value: host } }, querystring } });

		const redirect = run("www.akaiserauer.com", "/writing/agent-guardrails", {
			a: { value: "1" },
		});
		expect(redirect?.statusCode).toBe(301);
		expect(redirect?.headers?.location.value).toBe(
			"https://akaiserauer.com/writing/agent-guardrails?a=1",
		);
		expect(run("www.akaiserauer.com", "/")?.headers?.location.value).toBe(
			"https://akaiserauer.com/",
		);
		// The previous domain and its www keep redirecting to the apex.
		for (const host of ["andrewkaiserauer.com", "www.andrewkaiserauer.com"]) {
			const legacy = run(host, "/research/model-routing", { q: { value: "a" } });
			expect(legacy?.statusCode).toBe(301);
			expect(legacy?.headers?.location.value).toBe(
				"https://akaiserauer.com/research/model-routing?q=a",
			);
		}
		// The staging hostname stays usable for verification before DNS moves.
		expect(run("d111111abcdef8.cloudfront.net", "/")?.uri).toBe("/index.html");
		expect(run("akaiserauer.com", "/")?.uri).toBe("/index.html");
	});

	it("serves both domains from a DNS-validated certificate and DNS-only CNAMEs", async () => {
		const dns = await readFile("infra/aws/dns.tf", "utf8");
		const main = await readFile("infra/aws/main.tf", "utf8");

		expect(dns).toContain("aws.us_east_1");
		expect(dns).toContain('validation_method         = "DNS"');
		expect(dns).toContain("proxied = false");
		expect(dns).not.toContain("proxied = true");
		expect(main).toContain("aws_acm_certificate_validation.site.certificate_arn");
		expect(main).toContain("aliases             = local.all_aliases");
		expect(main).toContain("www.$" + "{var.legacy_domain_name}");
		expect(dns).toContain("local.zone_ids[each.value]");
	});

	it("keeps the AWS path inert until the owner flips the variables", async () => {
		const aws = await readFile(".github/workflows/aws-deploy.yml", "utf8");
		const cloudflare = await readFile(".github/workflows/cloudflare-deploy.yml", "utf8");

		// Push-to-main deploys only once AWS_EDGE_ENABLED is set; unset is off.
		expect(aws).toContain("vars.AWS_EDGE_ENABLED == 'true'");
		expect(aws).toContain("workflow_run:");
		// The Worker keeps deploying until the DNS cutover variable is set.
		expect(cloudflare).toContain("vars.AWS_EDGE_DNS_CUTOVER != 'true'");
		// The Cloudflare token for DNS is a different secret from the Worker's.
		expect(aws).toContain("secrets.CLOUDFLARE_DNS_API_TOKEN");
		expect(aws).toContain("vars.CLOUDFLARE_LEGACY_ZONE_ID");
		expect(aws).not.toContain("secrets.CLOUDFLARE_API_TOKEN");
		expect(aws).not.toContain("secrets.CLOUDFLARE_ACCOUNT_ID");
	});

	it("uses OIDC and preserves cache and MIME metadata during deployment", async () => {
		const workflow = await readFile(".github/workflows/aws-deploy.yml", "utf8");

		expect(workflow).toContain("environment: aws-production");
		expect(workflow).toContain("id-token: write");
		// Public repository: the role ARN and account id stay in secrets.
		expect(workflow).toContain("role-to-assume: ${{ secrets.AWS_DEPLOY_ROLE_ARN }}");
		expect(workflow).not.toMatch(/\b\d{12}\b/);
		expect(workflow).toContain("S3_ORIGIN:");
		expect(workflow).toContain("--delete");
		expect(workflow).toContain("public,max-age=31536000,immutable");
		expect(workflow.match(/--content-type image\/png/g)).toHaveLength(2);
		expect(workflow).not.toMatch(/AWS_ACCESS_KEY_ID|AWS_SECRET_ACCESS_KEY/);
	});
});

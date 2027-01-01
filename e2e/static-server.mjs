// Serves the static export in out/ to the end-to-end suite. Clean URLs come from
// the production CloudFront function, so the suite also exercises its rewrites.
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../out", import.meta.url));
const source = await readFile(new URL("../infra/aws/rewrite.js", import.meta.url), "utf8");
const rewrite = new Function(`${source}\nreturn handler;`)();

const types = {
	".css": "text/css",
	".html": "text/html; charset=utf-8",
	".js": "text/javascript",
	".json": "application/json",
	".pdf": "application/pdf",
	".png": "image/png",
	".svg": "image/svg+xml",
	".txt": "text/plain; charset=utf-8",
	".woff2": "font/woff2",
	".xml": "application/xml",
};

const notFound = await readFile(join(root, "404.html"));

createServer(async (req, res) => {
	const { pathname } = new URL(req.url ?? "/", "http://localhost");
	const { uri } = rewrite({
		request: { uri: pathname, querystring: {}, headers: {} },
	});
	try {
		const body = await readFile(join(root, normalize(decodeURIComponent(uri))));
		// Only the generated metadata images have no extension.
		res.writeHead(200, { "content-type": types[extname(uri)] ?? "image/png" });
		res.end(body);
	} catch {
		res.writeHead(404, { "content-type": types[".html"] });
		res.end(notFound);
	}
}).listen(Number(process.argv[2] ?? 3000), "localhost");

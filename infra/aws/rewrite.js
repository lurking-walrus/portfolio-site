// Viewer-request CloudFront Function. Replaces what the Cloudflare Worker
// (infra/cloudflare/worker.js) and its `html_handling: auto-trailing-slash`
// did: one canonical host, and clean URLs for the exported pages.
var CANONICAL_HOST = "akaiserauer.com";

function queryString(querystring) {
	var parts = [];
	for (var key in querystring) {
		var entry = querystring[key];
		if (entry.multiValue) {
			for (var i = 0; i < entry.multiValue.length; i++) {
				parts.push(key + "=" + entry.multiValue[i].value);
			}
		} else if (entry.value === "") {
			parts.push(key);
		} else {
			parts.push(key + "=" + entry.value);
		}
	}
	return parts.length > 0 ? "?" + parts.join("&") : "";
}

function handler(event) {
	var request = event.request;
	var uri = request.uri;

	// www, andrewkaiserauer.com and www.andrewkaiserauer.com (any alias that is
	// not the canonical host) -> apex, 301, path and query preserved. The
	// *.cloudfront.net staging hostname is left alone so the distribution can
	// be tested before DNS moves, as the Worker did for workers.dev.
	var host = request.headers.host ? request.headers.host.value : CANONICAL_HOST;
	if (host !== CANONICAL_HOST && !host.endsWith(".cloudfront.net")) {
		return {
			statusCode: 301,
			statusDescription: "Moved Permanently",
			headers: {
				location: {
					value: "https://" + CANONICAL_HOST + uri + queryString(request.querystring),
				},
			},
		};
	}

	if (uri === "/") {
		request.uri = "/index.html";
		return request;
	}

	// These generated metadata images intentionally have no file extension.
	if (uri === "/icon" || uri === "/opengraph-image") {
		return request;
	}

	if (uri.endsWith("/")) {
		uri = uri.slice(0, -1);
	}

	var fileName = uri.slice(uri.lastIndexOf("/") + 1);
	if (!fileName.includes(".")) {
		request.uri = uri + ".html";
	}

	return request;
}

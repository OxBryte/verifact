import https from "https";

export interface RequestOptions {
  host: string;
  path: string;
  method: string;
  headers: Record<string, string>;
  body?: string;
}

/**
 * Perform an HTTPS request to OKX API with automatic DNS-failover to Cloudflare CDN IP.
 * Bypasses local DNS blocks on the host system by falling back to 104.18.43.174.
 */
export function requestOKX(opts: RequestOptions): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const runRequest = (targetHost: string, useSNI: boolean) => {
      const headers = { ...opts.headers };
      if (useSNI) {
        headers["Host"] = opts.host;
      }

      const requestOptions: https.RequestOptions = {
        hostname: targetHost,
        port: 443,
        path: opts.path,
        method: opts.method.toUpperCase(),
        headers,
        timeout: 5000,
      };

      if (useSNI) {
        requestOptions.servername = opts.host; // Set TLS SNI
      }

      const req = https.request(requestOptions, (res) => {
        let responseBody = "";
        res.on("data", (chunk) => {
          responseBody += chunk;
        });
        res.on("end", () => {
          resolve({ status: res.statusCode ?? 200, body: responseBody });
        });
      });

      req.on("error", (err: any) => {
        // Fall back to direct Cloudflare IP if DNS resolution / connection fails
        if (targetHost === opts.host) {
          console.warn(`[HTTP] Connection to ${opts.host} failed (${err.code ?? err.message}). Trying Cloudflare IP fallback (104.18.43.174)...`);
          runRequest("104.18.43.174", true);
        } else {
          reject(err);
        }
      });

      req.on("timeout", () => {
        req.destroy();
        if (targetHost === opts.host) {
          console.warn(`[HTTP] Connection to ${opts.host} timed out. Trying Cloudflare IP fallback...`);
          runRequest("104.18.43.174", true);
        } else {
          reject(new Error("Request timeout"));
        }
      });

      if (opts.body) {
        req.write(opts.body);
      }
      req.end();
    };

    // Start with the standard hostname
    runRequest(opts.host, false);
  });
}

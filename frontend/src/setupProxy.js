const { createProxyMiddleware } = require("http-proxy-middleware");

module.exports = function setupProxy(app) {
  app.use(
    ["/api", "/health"],
    createProxyMiddleware({
      target: "http://127.0.0.1:8000",
      onProxyReq(proxyReq, req) {
        if (req.headers.origin === "http://localhost:3001" || req.headers.origin === "http://127.0.0.1:3001") {
          proxyReq.setHeader("Origin", "http://localhost:3000");
        }
      },
    })
  );
};

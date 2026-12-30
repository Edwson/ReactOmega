# Where the site lives

https://edwson.github.io/ReactOmega/ is the only copy. `.github/workflows/pages.yml` builds `web/` and publishes it on every push to `main`.

The old copy at edwson.com/ReactOmega redirects there and is no longer updated.

To check a production build on your machine:

```bash
cd web && npm install && npm run build
mkdir -p /tmp/site && ln -sfn "$PWD/out" /tmp/site/ReactOmega
cd /tmp/site && python3 -m http.server 8080   # http://localhost:8080/ReactOmega/
```

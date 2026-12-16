# deploy/: development only

Everything in this folder is for **running Morph on a developer machine**. It is not the production deployment. The real
deployment configuration (web server, service units, secrets, backups, monitoring) lives in a separate repository.

| Path | Use |
| --- | --- |
| `compose.yml`, `grafana/` | Postgres and Grafana for local development (copy `.env.example` to `.env` and set your own values; never commit `.env`). |
| `nginx/` | A **reference** nginx config. It documents what the app needs from whatever serves it: pretty URLs with a real 404, the headers from the build's `security-headers.conf`, the long-lived `/ort/` and `/models/` locations, and the `/api/` proxy. A production repo can copy or adapt it; it is not used by the dev setup. |
| `fetch-models.sh`, `models.sha256` | Downloads the speech-to-text models and checks them. In development use `deploy/fetch-models.sh web/public/models`. The production repo can call the same script with its own target folder (`models.sha256` is the contract between the script and `web/src/app/core/speech/speech-models.ts`). |

What the other repository has to provide, taken from this one:

- the web build (`cd web && SITE_URL=https://<site> npm run build`, output in `web/dist/web/browser`, plus `web/dist/web/security-headers.conf`);
- the API (`dotnet publish server/src/Morph.Api -c Release`) with its settings from the table in the main README;
- the model files, if speech-to-text is wanted (`/models/`, see `nginx/README.md`).

Do not put production secrets, host names or tokens in this folder.

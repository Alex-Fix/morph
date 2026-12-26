# deploy/: development only

Everything in this folder is for **running Morph on a developer machine**. It is not the production deployment. The real
deployment configuration (web server, service units, secrets, backups, monitoring) lives in a separate repository.

| Path | Use |
| --- | --- |
| `compose.yml`, `grafana/` | Postgres and Grafana for local development (copy `.env.example` to `.env` and set your own values; never commit `.env`). |
| `fetch-ocr-data.sh`, `ocr-data.sha256` | Downloads the OCR language data (tessdata_fast) and checks it. In development use `deploy/fetch-ocr-data.sh web/public/ocr-lang`. The host serves the folder at `/ocr-lang/` (immutable cache). |
| `notices/` | The licence notices the two scripts put next to the files as `NOTICE.txt`. Made by `npm run licences` in `web/`; do not edit them by hand. A copy of a script needs this folder too. |
| `fetch-models.sh`, `models.sha256` | Downloads the speech-to-text models, the background-removal model (U-2-Netp), the model that finds notes (SwiftF0) and the piano models (Transkun, Beat This!; from this repository's release `piano-models-1`) and the piano sound the notes are played with (Salamander Grand Piano; release `piano-samples-1`) and checks them. In development use `deploy/fetch-models.sh web/public/models`. The production repo can call the same script with its own target folder (`models.sha256` is the contract between the script and `web/src/app/core/speech/speech-models.ts`, `tools/bgremove/bg-model.ts`, `tools/audio/notes-model.ts`, `tools/audio/piano-model.ts` and `tools/audio/piano-samples.ts`). |
| `export-piano-models.py` | How the ONNX files of the release `piano-models-1` are made from the official weights. Needs PyTorch and is run by hand, never by a build. |
| `make-piano-samples.py` | How `piano.bin` of the release `piano-samples-1` is made from the recordings of the Salamander Grand Piano (CC BY 3.0): which notes and layers, how long, and as MP3. Needs numpy and soundfile and is run by hand; the same versions give the same file. |

This repository now also builds the two container images that the other repository runs (API and nginx with the web build): see [docs/docker-images.md](../docs/docker-images.md). It lists the settings, probes and the publish workflow; the web image already contains the speech models and OCR data (it runs the two fetch scripts during its build). Without the images, the other repository has to provide, taken from this one:

- the web build (`cd web && SITE_URL=https://<site> npm run build`, output in `web/dist/web/browser`, plus `web/dist/web/security-headers.conf` and, for the C# sandbox, `web/dist/web/sandbox-headers.conf`; needs the .NET 11 SDK);
- the API (`dotnet publish server/src/Morph.Api -c Release`) with its settings from the table in the main README;
- the OCR language files, if reading scanned PDFs is wanted (`/ocr-lang/`: the folder written by `fetch-ocr-data.sh`, immutable cache; the files are already gzipped, so serve them as they are and do not add `Content-Encoding`);
- the model files, if speech-to-text, the Remove background tool or the Notes mode of the Audio tool is wanted (`/models/`: serve the folder with `fetch-models.sh`, no gzip, immutable cache).

Do not put production secrets, host names or tokens in this folder.

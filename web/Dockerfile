# Morph web app: the Angular build served by nginx (unprivileged, port 8080), with /api proxied to the API.
#
#   docker build -t morph-web --build-arg SITE_URL=https://morph.example -f web/Dockerfile .
#   docker run --rm -p 8080:8080 -e API_UPSTREAM=api:8080 morph-web
#
# The build context is the repository root (the model and language-data scripts live in deploy/). SITE_URL is the public address (it ends up in canonical links, the sitemap and
# the social cards), so build one image per site. Runtime settings are environment variables, see docs/docker-images.md.
# Exactly the .NET SDK that web/csharp/global.json asks for, only to build the engine of the C# sandbox. Change both together.
FROM mcr.microsoft.com/dotnet/sdk:11.0.101-alpine3.24 AS dotnet

FROM public.ecr.aws/docker/library/node:22-alpine AS build
ARG SITE_URL
RUN apk add --no-cache ca-certificates-bundle libgcc libssl3 libstdc++ zlib
COPY --from=dotnet /usr/share/dotnet /usr/share/dotnet
ENV PATH="$PATH:/usr/share/dotnet" DOTNET_ROOT=/usr/share/dotnet DOTNET_SYSTEM_GLOBALIZATION_INVARIANT=1 DOTNET_CLI_TELEMETRY_OPTOUT=1
WORKDIR /app/web
COPY web/package.json web/package-lock.json ./
RUN npm ci --no-audit --no-fund
# The C# engine in a layer of its own: it takes a minute or two and seldom changes.
COPY web/csharp/ csharp/
COPY web/src/app/core/sandbox/ src/app/core/sandbox/
RUN npm run build:csharp
COPY web/ .
# The version the app shows and sends with its usage statistics comes from package.json, so a release tag (v1.2.3 or v1.2.3-rc1) is
# written there before the build. Anything else (a pull request build, "dev") keeps the version in the file.
ARG VERSION=dev
RUN case "$VERSION" in v[0-9]*.[0-9]*.[0-9]*) npm pkg set version="${VERSION#v}" ;; esac
# Fails when SITE_URL is missing: a build without it would publish pages that point at the wrong address.
RUN test -n "$SITE_URL" && SITE_URL="$SITE_URL" npm run build

# The speech models and the OCR language data are downloaded here, once per build, from the pinned revisions and checked
# against deploy/models.sha256 and deploy/ocr-data.sha256. The result is part of the image: nothing is fetched at runtime.
FROM public.ecr.aws/docker/library/alpine:3.22 AS data
RUN apk add --no-cache bash curl coreutils gzip
COPY deploy/fetch-models.sh deploy/fetch-ocr-data.sh deploy/models.sha256 deploy/ocr-data.sha256 /deploy/
# Their licences, which the scripts put next to the files as NOTICE.txt.
COPY deploy/notices/ /deploy/notices/
RUN /deploy/fetch-models.sh /data/models && /deploy/fetch-ocr-data.sh /data/ocr-lang

# The slim variant: nginx and its start scripts without curl, njs and the extra modules, which Morph does not use.
FROM public.ecr.aws/nginx/nginx-unprivileged:1.30-alpine-slim AS base

FROM base AS system
USER root
# Pull the security fixes of the Alpine packages that were released after the base image was built. nginx itself comes from nginx.org
# and is updated only through the base tag above: move the tag when its branch ends (docs/docker-images.md).
# VERSION is declared before the upgrade so that a new version does not reuse an old, cached upgrade.
ARG VERSION=dev
RUN apk upgrade --no-cache

# The list of Alpine packages in the image, with their licence texts. Stops for a package or licence that is not in
# web/docker/licences/ (docs/docker-images.md, "Licences inside the images").
FROM system AS licences
# The source image of this release (ghcr.io/.../morph-sources:<version>), written into SOURCE.txt. Set by the image workflow only.
ARG SOURCE_IMAGE=
COPY --from=base /lib/apk/db/installed /base-installed
COPY web/docker/licences/ /in/
COPY web/docker/packages.sh /in/
RUN sh /in/packages.sh /base-installed /lib/apk/db/installed /in /out

FROM system AS final
ARG VERSION=dev
ARG SOURCE_IMAGE=
LABEL org.opencontainers.image.title="morph-web" \
      org.opencontainers.image.description="Morph web app behind nginx" \
      org.opencontainers.image.source="https://github.com/Alex-Fix/morph" \
      org.opencontainers.image.version="$VERSION" \
      io.github.alex-fix.morph.sources="$SOURCE_IMAGE"
RUN rm -f /etc/nginx/conf.d/default.conf /usr/share/nginx/html/* \
 && mkdir -p /etc/nginx/morph \
 && chown -R 101:0 /etc/nginx/morph
COPY --from=licences /out/ /usr/share/licenses/morph/
COPY --from=build /app/web/dist/web/browser/ /usr/share/nginx/html/
COPY --from=data /data/models/ /usr/share/nginx/models/
COPY --from=data /data/ocr-lang/ /usr/share/nginx/ocr-lang/
COPY --from=build /app/web/dist/web/security-headers.conf /app/web/dist/web/sandbox-headers.conf /etc/nginx/morph/
COPY web/docker/hsts.conf /etc/nginx/morph/hsts.conf
COPY web/docker/default.conf.template /etc/nginx/templates/default.conf.template
# Lets a deployment check which build is running: GET /version.txt
RUN printf '%s\n' "$VERSION" > /usr/share/nginx/html/version.txt
# API_UPSTREAM: host:port of the API (a Docker service name works; in Kubernetes use the full name, for example api.<namespace>.svc.cluster.local:8080, because nginx does not apply search domains; it is looked up again every 10 seconds).
# HSTS_VALUE: leave empty until the whole domain works over https, then for example "max-age=31536000".
# REAL_IP_FROM / REAL_IP_HEADER: when a proxy in front of this container (ingress, tunnel) sends the visitor's address in a
# header, set these so rate limiting sees visitors, not the proxy. REAL_IP_FROM is ONE address or network (never 0.0.0.0/0: anyone could then fake visitor addresses); neither may be empty.
ENV NGINX_ENTRYPOINT_LOCAL_RESOLVERS=1 \
    NGINX_ENVSUBST_FILTER='^(API_UPSTREAM|HSTS_VALUE|REAL_IP_|NGINX_LOCAL_RESOLVERS)' \
    API_UPSTREAM=api:8080 \
    HSTS_VALUE="" \
    REAL_IP_FROM=127.0.0.1 \
    REAL_IP_HEADER=X-Forwarded-For
USER 101
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s CMD wget -q -O /dev/null http://127.0.0.1:8080/healthz || exit 1

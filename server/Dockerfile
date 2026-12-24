# Morph API as a small Native AOT image (no shell, runs as a non-root user).
#
#   docker build -t morph-api -f server/Dockerfile server
#   docker run --rm -p 8080:8080 -e ConnectionStrings__Morph="Host=...;Database=morph;Username=...;Password=..." morph-api
#
# The build context is the server/ folder. Settings come from environment variables (README, "API settings");
# nothing secret is baked in. Probes: GET /health (liveness, no database) and GET /api/health (readiness, checks the database).

# Chiseled Ubuntu: only the native libraries the binary needs, no shell or package manager.
FROM mcr.microsoft.com/dotnet/runtime-deps:11.0-resolute-chiseled AS base

FROM mcr.microsoft.com/dotnet/sdk:11.0 AS build
# Native AOT links with clang and zlib.
RUN apt-get update \
 && apt-get install -y --no-install-recommends clang zlib1g-dev \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /src
COPY Directory.Build.props Directory.Packages.props ./
COPY src/Morph.Api/Morph.Api.csproj src/Morph.Api/
RUN dotnet restore src/Morph.Api/Morph.Api.csproj
COPY src/ src/
RUN dotnet publish src/Morph.Api -c Release --no-restore -o /out \
 && rm -f /out/*.dbg /out/*.pdb /out/appsettings.Development.json
# The list of Ubuntu and NuGet packages in the image, with their licence texts. Stops for a package or licence that is not in
# server/licences/ (docs/docker-images.md, "Licences inside the images").
COPY licences/ /src/licences/
COPY --from=base /var/lib/dpkg/status /base/var/lib/dpkg/status
COPY --from=base /usr/share/doc/ /base/usr/share/doc/
# The source image of this release (ghcr.io/.../morph-sources:<version>), written into SOURCE.txt. Set by the image workflow only.
ARG SOURCE_IMAGE=
RUN sh licences/packages.sh /base /root/.nuget/packages /usr/share/common-licenses licences /licences

FROM base AS final
ARG VERSION=dev
ARG SOURCE_IMAGE=
LABEL org.opencontainers.image.title="morph-api" \
      org.opencontainers.image.description="Morph stats and feedback API" \
      org.opencontainers.image.source="https://github.com/Alex-Fix/morph" \
      org.opencontainers.image.version="$VERSION" \
      io.github.alex-fix.morph.sources="$SOURCE_IMAGE"
WORKDIR /app
COPY --from=build /out/ ./
# /usr/share/licenses/morph/ and the common licence texts that the copyright files of the base image point to.
COPY --from=build /licences/ /
ENV ASPNETCORE_HTTP_PORTS=8080 \
    DOTNET_gcServer=0
EXPOSE 8080
# The chiseled image already runs as the non-root "app" user (uid 1654).
USER 1654
ENTRYPOINT ["./Morph.Api"]

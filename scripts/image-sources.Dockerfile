# morph-sources:<version>: the source of the GPL, LGPL and MPL system packages in the two app images of the same version.
# The build context is the folder that scripts/image-sources.mjs filled; the image workflow builds it and, for a release, pushes it
# before the app images. Nothing runs in it: copy the files out, see docs/docker-images.md, "Source code of the images".
FROM scratch
ARG VERSION=dev
LABEL org.opencontainers.image.title="morph-sources" \
      org.opencontainers.image.description="Source code of the GPL, LGPL and MPL system packages in the Morph images (not of the web app engines such as FFmpeg or Pyodide)" \
      org.opencontainers.image.source="https://github.com/Alex-Fix/morph" \
      org.opencontainers.image.version="$VERSION"
COPY . /sources/
# Never run; "docker create" asks for a command.
CMD ["/sources/README.txt"]

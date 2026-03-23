FROM alpine:3.21

ARG PB_VERSION=0.35.1
ARG TARGETARCH

RUN apk add --no-cache unzip ca-certificates

# PocketBase publishes architecture-specific release archives.
RUN case "${TARGETARCH}" in \
	"arm64") export PB_ARCH="arm64" ;; \
	"amd64") export PB_ARCH="amd64" ;; \
	*) echo "Unsupported TARGETARCH: ${TARGETARCH}" && exit 1 ;; \
	esac && \
	wget -O /tmp/pocketbase.zip "https://github.com/pocketbase/pocketbase/releases/download/v${PB_VERSION}/pocketbase_${PB_VERSION}_linux_${PB_ARCH}.zip" && \
	unzip /tmp/pocketbase.zip -d /pb/ && \
	chmod +x /pb/pocketbase

WORKDIR /pb

COPY pocketbase/pb_hooks /pb/pb_hooks
COPY pocketbase/pb_migrations /pb/pb_migrations

EXPOSE 8090

CMD ["/pb/pocketbase", "serve", "--http=0.0.0.0:8090"]

FROM --platform=$BUILDPLATFORM node:26@sha256:92161bd46fb90ae229ff170d73c37f231bb152f52d2264b72b8ac5d00c760f21 AS dev
# The user that runs everything; set to your own ids if they are not 1000.
ARG USER_ID=1000
ARG GROUP_ID=1000
RUN groupmod -o -g "$GROUP_ID" node && usermod -o -u "$USER_ID" node
WORKDIR /app
RUN mkdir /data && chown node:node /app /data
USER node
COPY --chown=node:node package.json package-lock.json ./
RUN npm ci
COPY --chown=node:node . .
EXPOSE 5173
CMD ["npm", "run", "dev", "--", "--host", "0.0.0.0"]

FROM dev AS build
# The version of a release, which the game shows. Empty: that of package.json.
ARG VERSION=
RUN npm run build && node infrastructure/budget.mjs

# What runs without a screen, the same for every kind of processor: the server and the packages it needs.
FROM --platform=$BUILDPLATFORM node:26-slim@sha256:a74d637856659a6f5bb7e8e815a0c9c0be1901711ae0d0279c1e8a53e8d0c27e AS app
WORKDIR /out
COPY package.json package-lock.json ./
# Optional ones are compiled for one kind of processor and only make things a little faster.
RUN npm ci --omit=dev --omit=optional \
  && rm -rf node_modules/.package-lock.json package-lock.json \
  && test -z "$(find . -name '*.node')"
COPY --from=build /app/dist-server ./dist-server

# The only compiled package: SQLite with encryption, for each kind of processor. Named as Docker names them.
FROM --platform=$BUILDPLATFORM node:26-slim@sha256:a74d637856659a6f5bb7e8e815a0c9c0be1901711ae0d0279c1e8a53e8d0c27e AS native
WORKDIR /work
COPY package.json package-lock.json ./
RUN set -e; for pair in x64:amd64 arm64:arm64; do \
    npm ci --omit=dev --ignore-scripts --os=linux --cpu="${pair%:*}" --libc=glibc; \
    mkdir -p "/native/${pair#*:}/node_modules/@libsql"; \
    mv "node_modules/@libsql/linux-${pair%:*}-gnu" "/native/${pair#*:}/node_modules/@libsql/"; \
  done

# Game server behind a web server, for matches with several people
FROM node:26-slim@sha256:a74d637856659a6f5bb7e8e815a0c9c0be1901711ae0d0279c1e8a53e8d0c27e AS prod-server
ARG USER_ID=1000
ARG GROUP_ID=1000
RUN groupmod -o -g "$GROUP_ID" node && usermod -o -u "$USER_ID" node && mkdir /data && chown node:node /data
WORKDIR /app
ENV NODE_ENV=production
ARG TARGETARCH
COPY --from=app /out ./
COPY --from=native /native/$TARGETARCH ./
USER node
CMD ["node", "dist-server/main.js"]

# Everything with the name of the app in it, which comes from app.json.
FROM build AS rendered
USER root
ARG VERSION=0.0.0
RUN node infrastructure/packages/render.mjs "$VERSION" /rendered \
  && node infrastructure/packages/licenses.mjs > /rendered/THIRD-PARTY-LICENSES.txt \
  && cp LICENSE /rendered/ \
  && mkdir -p /empty/data

FROM nginx:alpine@sha256:25a0ee122bb000ec1286aa01f6dd34c8e01fb1a2c730e723398c513093cdc2c8 AS prod
COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
COPY --chmod=755 deploy/nginx-gateways.sh /docker-entrypoint.d/40-gateways.sh
COPY --from=build /app/dist /usr/share/nginx/html
# The licences of what is in the files above.
COPY --from=rendered /rendered/THIRD-PARTY-LICENSES.txt /rendered/LICENSE /usr/share/nginx/html/

# The whole game in one image. Everything it keeps is in /data.
FROM node:26-slim@sha256:a74d637856659a6f5bb7e8e815a0c9c0be1901711ae0d0279c1e8a53e8d0c27e AS release
ENV NODE_ENV=production WEB_DIR=web HOST="" PORT=8080 ADMIN_HOST=0.0.0.0 ADMIN_PORT=8081 \
  CONFIG_FILE=/data/config/server.yaml CONFIG_EXAMPLE=server.example.yaml \
  DATABASE_FILE=/data/accounts.sqlite BACKUP_FOLDER=/data/backups
WORKDIR /app
ARG TARGETARCH
COPY --from=app /out ./
COPY --from=native /native/$TARGETARCH ./
COPY --from=build /app/dist web
COPY config/server.example.yaml ./
COPY --from=rendered /rendered/THIRD-PARTY-LICENSES.txt /rendered/LICENSE ./
# Nothing is run here, so that images for other processors need no emulation.
COPY --from=rendered --chown=node:node /empty/data /data
USER node
VOLUME /data
EXPOSE 8080 8081
# Over https if server.yaml says so, whoever has signed the certificate.
HEALTHCHECK --interval=30s --start-period=20s --start-interval=1s CMD ["node", "-e", "process.env.NODE_TLS_REJECT_UNAUTHORIZED=0;const ask=s=>fetch(`${s}://localhost:${process.env.PORT}/multiplayer/api/health`).then(r=>{if(!r.ok)throw r.status});ask('http').catch(()=>ask('https')).then(()=>process.exit(0),()=>process.exit(1))"]
CMD ["node", "dist-server/main.js"]

# tar, deb and rpm: docker build --target packages --build-arg VERSION=1.2.3 --output release .
FROM --platform=$BUILDPLATFORM goreleaser/nfpm:v2.49.2@sha256:e99e1949b642d2062086ad5d26e83259ff063ee5e05d7dfec2d031af6d3e9c61 AS nfpm

FROM --platform=$BUILDPLATFORM node:26@sha256:92161bd46fb90ae229ff170d73c37f231bb152f52d2264b72b8ac5d00c760f21 AS packager
COPY --from=nfpm /usr/bin/nfpm /usr/local/bin/nfpm
COPY --from=app /out /program
COPY --from=build /app/dist /program/web
COPY config/server.example.yaml /program/
COPY --from=native /native /native
COPY --from=rendered /rendered /rendered
COPY infrastructure/packages /packages
RUN /packages/build.sh /program /native /rendered /release

FROM scratch AS packages
COPY --from=packager /release /

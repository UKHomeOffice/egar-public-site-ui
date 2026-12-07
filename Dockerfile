FROM node:24.22.1-alpine3.24 AS development

RUN apk upgrade --no-cache && \
    apk add --no-cache curl

RUN mkdir -p /public-site/ && \
    mkdir -p /var/log/nodejs/ && \
    touch /var/log/nodejs/app.log

COPY src /public-site

RUN chown -R node /public-site/ && \
    chown -R node /var/log/nodejs/

USER 1000

EXPOSE 3000

WORKDIR /public-site/

RUN npm ci && npm audit --audit-level=moderate

FROM development AS production

WORKDIR /public-site/

RUN npm ci --omit dev

USER root
RUN rm -rf /usr/local/lib/node_modules/npm && \
    rm -f /usr/local/bin/npm /usr/local/bin/npx
USER 1000

CMD ["node", "start"]

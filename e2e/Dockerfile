FROM mcr.microsoft.com/playwright:v1.66.1-noble
WORKDIR /e2e
RUN npm init -y >/dev/null && npm install --no-audit --no-fund playwright@1.66.1
COPY scenario.mjs ./
CMD ["node", "scenario.mjs"]

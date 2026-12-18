FROM node:24-slim AS sdk
WORKDIR /src
COPY package.json package-lock.json ./
RUN npm ci
COPY web/activity.js web/
RUN npm run build

FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN python -m pip install --no-cache-dir -r requirements.txt
COPY balloon_frontier balloon_frontier
COPY data data
COPY web web
COPY --from=sdk /src/web/dist web/dist
ENV HOST=0.0.0.0 PORT=8080 PYTHONDONTWRITEBYTECODE=1
EXPOSE 8080
USER 65534:65534
CMD ["python", "-m", "balloon_frontier.web"]

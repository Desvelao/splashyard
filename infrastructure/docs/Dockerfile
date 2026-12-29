# Builds and serves the documentation. The repository is mounted at /docs.
FROM python:3.15-slim@sha256:0f67aa500f18586fe4e9bb124c4431661e28e5254fddab76027fc8b8fc751b8a
RUN apt-get update && apt-get install -y --no-install-recommends git && rm -rf /var/lib/apt/lists/* \
  && git config --system --add safe.directory /docs
COPY requirements.txt /tmp/
RUN pip install --no-cache-dir -r /tmp/requirements.txt
ENV HOME=/tmp PYTHONDONTWRITEBYTECODE=1
WORKDIR /docs
EXPOSE 8000
CMD ["mkdocs", "serve", "--livereload", "--dev-addr", "0.0.0.0:8000"]

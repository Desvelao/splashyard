# Builds and serves the documentation. The repository is mounted at /docs.
FROM python:3.13-slim@sha256:8ecf205d1da0963036b80808e1d91b2a92c6eb305ecf9e663b5b4934e33d0f1f
RUN apt-get update && apt-get install -y --no-install-recommends git && rm -rf /var/lib/apt/lists/* \
  && git config --system --add safe.directory /docs
COPY requirements.txt /tmp/
RUN pip install --no-cache-dir -r /tmp/requirements.txt
ENV HOME=/tmp PYTHONDONTWRITEBYTECODE=1
WORKDIR /docs
EXPOSE 8000
CMD ["mkdocs", "serve", "--livereload", "--dev-addr", "0.0.0.0:8000"]

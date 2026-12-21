FROM python:3.12-slim
WORKDIR /app
# lightgbm needs the OpenMP runtime
RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 && rm -rf /var/lib/apt/lists/*
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY . .
ENV AUTH_REQUIRED=true
# Fewer glibc malloc arenas: stops RSS creeping up when the thread pool serves requests in parallel.
ENV MALLOC_ARENA_MAX=2
EXPOSE 8000
# $PORT is set by Render/Railway/Fly; 8000 is the default
CMD ["sh", "-c", "uvicorn main:app --host 0.0.0.0 --port ${PORT:-8000}"]

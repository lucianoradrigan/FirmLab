# The narrating voice of the demo videos (tools/videos/README.md): Kokoro-82M, Apache-2.0, local and
# on the CPU. Its weights (~330 MB) download once into the folder mounted at /models.
FROM python:3.12-slim
RUN apt-get update && apt-get install -y --no-install-recommends espeak-ng && rm -rf /var/lib/apt/lists/*
RUN pip install --no-cache-dir kokoro==0.9.4 misaki==0.9.4 soundfile==0.14.0 \
      https://github.com/explosion/spacy-models/releases/download/en_core_web_sm-3.8.0/en_core_web_sm-3.8.0-py3-none-any.whl
# a spaCy plugin that kokoro does not use and that breaks with this torch
RUN pip uninstall -y spacy-curated-transformers curated-transformers curated-tokenizers
ENV HF_HOME=/models
COPY voz.py /voz.py
ENTRYPOINT ["python", "-I", "/voz.py"]

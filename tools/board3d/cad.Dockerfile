# Throwaway image for tools/board3d/step2glb.py and pi5_cad.py: OpenCascade (OCP), trimesh, numpy.
# Built locally by cad.sh; never published. CAD originals are mounted read-only, never copied in.
FROM python:3.13.18-bookworm
RUN apt-get update && apt-get install -y --no-install-recommends libgl1 libglu1-mesa libxrender1 libxi6 libxkbcommon0 \
    && rm -rf /var/lib/apt/lists/*
RUN pip install --no-cache-dir cadquery-ocp==7.8.1.1.post1 trimesh==4.6.8 numpy==2.2.6

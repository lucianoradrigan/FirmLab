# The handbooks' PDF (make theory-pdf): latexmk + pdflatex with the packages main.tex and
# handbook.sty use, ImageMagick for the "not included" placeholders, poppler for the checks.
# Runs without network once built.
FROM debian:trixie-slim
RUN apt-get update \
 && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
      latexmk texlive-latex-base texlive-latex-recommended texlive-latex-extra \
      texlive-pictures texlive-plain-generic texlive-fonts-recommended lmodern \
      imagemagick poppler-utils ghostscript make \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /work

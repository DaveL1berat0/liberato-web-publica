#!/bin/bash
# Publica la web: copia SOLO los archivos públicos del main del repo privado
# Liberato-Backend a este repo (liberato-web-publica) y hace push → GitHub Pages.
# Uso: scripts/publicar-desde-backend.sh [ruta-a-un-clon-de-Liberato-Backend] [rama]
set -euo pipefail
WEB="$(cd "$(dirname "$0")/.." && pwd)"
BACK="${1:-$HOME/Projects/liberato-web-v101}"
RAMA="${2:-main}"
git -C "$BACK" fetch -q origin "$RAMA"
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
git -C "$BACK" archive "origin/$RAMA" | tar -x -C "$TMP"
# Lista blanca: nada de .py, DOCS, Procfile, requirements, .env
cd "$TMP"
LISTA=$(ls -1 | grep -E '\.(html|js|css|ico|png|jpg|jpeg|webp|svg|txt|xml|webmanifest)$' | grep -v -E '^_lab|requirements\.txt$' || true)
for f in CNAME .nojekyll; do [ -e "$f" ] && LISTA="$LISTA $f"; done
[ -d media ] && LISTA="$LISTA media"
rsync -a --delete-after $LISTA "$WEB/"   # --delete solo actúa dentro de media/
cd "$WEB"
# Comprobación: nunca código de servidor ni secretos
if ls *.py DOCS Procfile .env 2>/dev/null | grep -q .; then echo "ALTO: hay archivos de servidor en la web"; exit 1; fi
if grep -rIl -E 'sk_live|service_role|SUPABASE_SERVICE|ADMIN_KEY *=|BEGIN (RSA|OPENSSH) PRIVATE' --exclude-dir=.git --exclude-dir=scripts . | grep -q .; then echo "ALTO: posible secreto en la web"; exit 1; fi
git add -A
if git diff --cached --quiet; then echo "Sin cambios: la web ya está al día."; exit 0; fi
SHA=$(git -C "$BACK" rev-parse --short "origin/$RAMA")
git commit -q -m "Publica la web desde Liberato-Backend@$SHA"
git push -q origin HEAD:main
echo "Publicado (Liberato-Backend@$SHA). GitHub Pages tarda ~1 min."

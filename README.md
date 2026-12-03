# liberato-web-publica

Web pública de **liberatocommunity.com**, servida por GitHub Pages (rama `main`, raíz).

Este repo contiene **solo** lo que el navegador necesita: HTML, CSS, JS, imágenes, `CNAME`, `404.html`, `robots.txt` y los iconos.
**Nunca** código de servidor (`*.py`), `DOCS/`, `Procfile`, `requirements.txt` ni `.env`.
El backend (FastAPI en Railway) vive en el repo **privado** `DaveL1berat0/Liberato-Backend`.

## Cómo se publica un cambio de la web

La fuente de los HTML sigue siendo `Liberato-Backend` (rama `main`), como siempre:

1. Haz y prueba el cambio en un clon de `Liberato-Backend` y súbelo a su `main` (Railway redespliega el backend; el HTML de ahí ya **no** se publica solo).
2. Publica la web:
   ```bash
   ~/Projects/liberato-web-publica/scripts/publicar-desde-backend.sh            # usa ~/Projects/liberato-web-v101
   ~/Projects/liberato-web-publica/scripts/publicar-desde-backend.sh <clon> main
   ```
   El script copia solo la lista blanca, se para si ve código de servidor o algo con pinta de secreto, hace commit y push. Pages tarda ~1 min.
3. Comprueba en vivo con `?cb=<algo>` para saltarte la caché.

Más adelante se puede automatizar con una GitHub Action en `Liberato-Backend` (hace falta el permiso `workflow` en el token de `gh`: `gh auth refresh -s workflow`).

## Vuelta atrás a Pages en el repo viejo

```bash
gh api -X DELETE repos/DaveL1berat0/liberato-web-publica/pages
gh repo edit DaveL1berat0/Liberato-Backend --visibility public --accept-visibility-change-consequences
gh api -X POST repos/DaveL1berat0/Liberato-Backend/pages -f 'source[branch]=main' -f 'source[path]=/'
gh api -X PUT  repos/DaveL1berat0/Liberato-Backend/pages -f cname=liberatocommunity.com -F https_enforced=true
```

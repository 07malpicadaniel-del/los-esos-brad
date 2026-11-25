# Exportación de Presentación Ejecutiva y Reporte Técnico

Este directorio contiene la presentación ejecutiva en formato **Marp Markdown** ([slides_ejecutivas.md](slides_ejecutivas.md)) lista para exportarse a PDF, PPTX o HTML sin dependencias cloud.

## 1. Exportar `slides_ejecutivas.md` con `marp-cli`

Usando `npx` (requiere Node.js y Chromium/Chrome instalado localmente):

```bash
cd presentacion

# Exportar a PDF (con acceso a ../evidencias/)
npx @marp-team/marp-cli slides_ejecutivas.md --allow-local-files --pdf -o slides_ejecutivas.pdf

# Exportar a PowerPoint editable (.pptx)
npx @marp-team/marp-cli slides_ejecutivas.md --allow-local-files --pptx -o slides_ejecutivas.pptx

# Exportar a HTML autónomo (incluyendo notas de presentador en modo presentador)
npx @marp-team/marp-cli slides_ejecutivas.md --allow-local-files -o slides_ejecutivas.html
```

## 2. Exportar `docs/reporte_tecnico.md` con `pandoc`

Desde la raíz del repositorio:

```bash
# Exportar a DOCX (Word / LibreOffice)
pandoc docs/reporte_tecnico.md -o presentacion/reporte_tecnico.docx --toc --resource-path=docs:.

# Exportar a PDF (requiere XeLaTeX o wkhtmltopdf / weasyprint)
pandoc docs/reporte_tecnico.md -o presentacion/reporte_tecnico.pdf --pdf-engine=xelatex --toc --resource-path=docs:.
```
